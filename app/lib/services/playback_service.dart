import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../data/models/queue_item.dart';
import '../data/models/song.dart';
import '../data/repositories/catalogue_repository.dart';
import '../data/repositories/playback_url_repository.dart';
import '../data/repositories/library_repository.dart';
import '../data/repositories/profile_repository.dart';
import '../data/repositories/download_repository.dart';
import '../features/auth/auth_controller.dart';
import 'audio_handler.dart';
import 'download_service.dart';

export 'audio_handler.dart' show playbackEngineProvider;

enum LoopMode { off, one, all }

/// Queue persistence (shared_preferences in the app, a fake in tests).
abstract class QueueStore {
  Future<QueueSnapshot?> load();

  Future<void> save(QueueSnapshot snapshot);
}

class SharedPreferencesQueueStore implements QueueStore {
  static const _key = 'playback_queue_v1';

  @override
  Future<QueueSnapshot?> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_key);
      if (raw == null) return null;
      final data = jsonDecode(raw) as Map<String, dynamic>;
      final items = (data['items'] as List? ?? const [])
          .whereType<Map>()
          .map((item) => QueueItem.fromJson(Map<String, dynamic>.from(item)))
          .toList();
      return QueueSnapshot(
        items: items,
        index: (data['index'] as num?)?.toInt() ?? 0,
        positionMs: (data['position_ms'] as num?)?.toInt() ?? 0,
      );
    } catch (_) {
      return null;
    }
  }

  @override
  Future<void> save(QueueSnapshot snapshot) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(
        _key,
        jsonEncode({
          'items': snapshot.items.map((item) => item.toJson()).toList(),
          'index': snapshot.index,
          'position_ms': snapshot.positionMs,
        }),
      );
    } catch (_) {
      // Persistence is best effort; playback keeps working without it.
    }
  }
}

final queueStoreProvider = Provider<QueueStore>((ref) => SharedPreferencesQueueStore());
final randomProvider = Provider<Random>((ref) => Random());

class PlaybackState {
  const PlaybackState({
    this.currentSong,
    this.queue = const [],
    this.index = 0,
    this.isPlaying = false,
    this.position = Duration.zero,
    this.duration = Duration.zero,
    this.shuffle = false,
    this.loopMode = LoopMode.off,
    this.speed = 1.0,
    this.crossfade = Duration.zero,
    this.sleepTimerRemaining,
    this.errorMessage,
  });

  final Song? currentSong;
  final List<Song> queue;
  final int index;
  final bool isPlaying;
  final Duration position;
  final Duration duration;
  final bool shuffle;
  final LoopMode loopMode;
  final double speed;
  final Duration crossfade;
  final Duration? sleepTimerRemaining;
  final String? errorMessage;

  PlaybackState copyWith({
    Song? currentSong,
    List<Song>? queue,
    int? index,
    bool? isPlaying,
    Duration? position,
    Duration? duration,
    bool? shuffle,
    LoopMode? loopMode,
    double? speed,
    Duration? crossfade,
    Duration? sleepTimerRemaining,
    bool clearSleepTimer = false,
    String? errorMessage,
    bool clearError = false,
  }) {
    return PlaybackState(
      currentSong: currentSong ?? this.currentSong,
      queue: queue ?? this.queue,
      index: index ?? this.index,
      isPlaying: isPlaying ?? this.isPlaying,
      position: position ?? this.position,
      duration: duration ?? this.duration,
      shuffle: shuffle ?? this.shuffle,
      loopMode: loopMode ?? this.loopMode,
      speed: speed ?? this.speed,
      crossfade: crossfade ?? this.crossfade,
      sleepTimerRemaining: clearSleepTimer ? null : (sleepTimerRemaining ?? this.sleepTimerRemaining),
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

final playbackControllerProvider =
    NotifierProvider<PlaybackController, PlaybackState>(PlaybackController.new);

/// Owns the queue, playback URL resolution and player control. Signed playback
/// URLs are fetched right before a track plays and never cached beyond it.
class PlaybackController extends Notifier<PlaybackState> {
  StreamSubscription<void>? _completedSubscription;
  StreamSubscription<Duration>? _positionSubscription;
  StreamSubscription<Duration?>? _durationSubscription;
  Timer? _sleepTimer;
  Timer? _persistTimer;
  List<int>? _shuffleOrder;
  bool _handlingCompletion = false;
  int _lastPersistedSecond = -10;

  PlaybackEngine get _engine => ref.read(playbackEngineProvider);

  @override
  PlaybackState build() {
    final engine = ref.watch(playbackEngineProvider);
    _completedSubscription = engine.onCompleted.listen((_) => _handleCompleted());
    _positionSubscription = engine.positionStream.listen((position) {
      state = state.copyWith(position: position);
      final second = position.inSeconds;
      if (second == 0 || (second - _lastPersistedSecond).abs() >= 5) {
        _lastPersistedSecond = second;
        _persist();
      }
    });
    _durationSubscription = engine.durationStream.listen((duration) {
      if (duration != null && duration > Duration.zero) {
        state = state.copyWith(duration: duration);
      }
    });
    ref.onDispose(() {
      _completedSubscription?.cancel();
      _positionSubscription?.cancel();
      _durationSubscription?.cancel();
      _sleepTimer?.cancel();
      _persistTimer?.cancel();
    });
    unawaited(Future<void>.microtask(_restore));
    return const PlaybackState();
  }

  Future<void> _restore() async {
    if (state.queue.isNotEmpty) return;
    try {
      final snapshot = await ref.read(queueStoreProvider).load();
      if (snapshot == null || snapshot.items.isEmpty || state.queue.isNotEmpty) return;
      final songs = snapshot.items.map((item) => item.song).toList();
      final index = snapshot.index.clamp(0, songs.length - 1);
      state = state.copyWith(
        queue: songs,
        index: index,
        currentSong: songs[index],
        position: Duration(milliseconds: snapshot.positionMs),
      );
    } catch (_) {
      // No saved queue: start empty.
    }
  }

  void _persist() {
    final songs = state.queue;
    final snapshot = QueueSnapshot(
      items: [for (final song in songs) QueueItem(song: song)],
      index: state.index,
      positionMs: state.position.inMilliseconds,
    );
    unawaited(ref.read(queueStoreProvider).save(snapshot).catchError((_) {}));
  }

  int _indexOf(String songId) => state.queue.indexWhere((song) => song.id == songId);

  Future<void> playSong(Song song) async {
    final existing = _indexOf(song.id);
    if (existing >= 0) {
      state = state.copyWith(index: existing, clearError: true);
    } else {
      final queue = List<Song>.of(state.queue)..add(song);
      state = state.copyWith(queue: queue, index: queue.length - 1, clearError: true);
    }
    _rebuildShuffle();
    await _playCurrent();
  }

  Future<void> setQueue(List<Song> songs, int index) async {
    if (songs.isEmpty) return;
    _shuffleOrder = null;
    state = state.copyWith(
      queue: List<Song>.of(songs),
      index: index.clamp(0, songs.length - 1),
      shuffle: false,
      clearError: true,
    );
    await _playCurrent();
  }

  Future<void> playAt(int index) async {
    if (index < 0 || index >= state.queue.length) return;
    state = state.copyWith(index: index, clearError: true);
    await _playCurrent();
  }

  Future<void> _playCurrent() async {
    final queue = state.queue;
    if (queue.isEmpty) return;
    final index = state.index.clamp(0, queue.length - 1);
    final song = queue[index];

    // Offline: play the completed local download and skip playback-url entirely.
    var offline = false;
    try {
      offline = await ref.read(offlineCheckProvider)();
    } catch (_) {
      offline = false;
    }
    if (offline) {
      final localPath = await _localPathFor(song.id);
      if (localPath != null) {
        await _playSource(Uri.file(localPath).toString(), song);
        return;
      }
    }

    String? url;
    try {
      url = await ref.read(playbackUrlRepositoryProvider).getPlaybackUrl(song.id);
    } catch (_) {
      url = null;
    }
    // The queue may have changed while the URL was loading.
    if (state.queue.isEmpty || state.queue[state.index.clamp(0, state.queue.length - 1)].id != song.id) {
      return;
    }
    if (url != null) {
      await _playSource(url, song);
      return;
    }
    // Fall back to a completed download when the URL cannot be fetched.
    final localPath = await _localPathFor(song.id);
    if (localPath != null) {
      await _playSource(Uri.file(localPath).toString(), song);
      return;
    }
    await _handlePlaybackUnavailable();
  }

  Future<String?> _localPathFor(String songId) async {
    try {
      final download = await ref.read(downloadRepositoryProvider).findCompletedForSong(songId);
      final path = download?.localPath;
      return (path == null || path.isEmpty) ? null : path;
    } catch (_) {
      return null;
    }
  }

  Future<void> _playSource(String source, Song song) async {
    await _engine.loadUrl(source, title: song.title, artist: song.artistName);
    await _engine.play();
    state = state.copyWith(
      currentSong: song,
      isPlaying: true,
      position: Duration.zero,
      duration: song.duration ?? Duration.zero,
    );
    _persist();
  }

  Future<void> _handlePlaybackUnavailable() async {
    state = state.copyWith(errorMessage: 'This track is not ready to play', isPlaying: false);
    if (state.index + 1 < state.queue.length) {
      state = state.copyWith(index: state.index + 1);
      await _playCurrent();
    }
  }

  Future<void> _handleCompleted() async {
    if (_handlingCompletion) return;
    _handlingCompletion = true;
    try {
      final queue = state.queue;
      if (queue.isEmpty) return;
      final finished = state.queue[state.index.clamp(0, queue.length - 1)];
      unawaited(_recordListening(finished));

      if (state.loopMode == LoopMode.one) {
        await _engine.seek(Duration.zero);
        await _engine.play();
        state = state.copyWith(position: Duration.zero, isPlaying: true);
        return;
      }

      int? next = _nextIndex();
      if (next == null) {
        if (state.loopMode == LoopMode.all) {
          next = state.shuffle ? (_shuffleOrder?.first ?? 0) : 0;
        } else {
          final appended = await _autoplayAppend();
          if (appended) next = state.index + 1;
        }
      }
      if (next == null) {
        state = state.copyWith(isPlaying: false);
        _persist();
        return;
      }
      state = state.copyWith(index: next);
      await _playCurrent();
    } finally {
      _handlingCompletion = false;
    }
  }

  int? _nextIndex() {
    final order = _shuffleOrder;
    if (state.shuffle && order != null && order.isNotEmpty) {
      final position = order.indexOf(state.index);
      if (position >= 0 && position + 1 < order.length) return order[position + 1];
      return null;
    }
    return state.index + 1 < state.queue.length ? state.index + 1 : null;
  }

  /// AutoPlay: when the last track ends and the preference is on, append up to
  /// five real catalogue rows that are not queued yet.
  Future<bool> _autoplayAppend() async {
    try {
      var autoplay = true;
      final userId = ref.read(currentUserIdProvider);
      if (userId != null) {
        try {
          autoplay = (await ref.read(profileRepositoryProvider).getPreferences(userId)).autoplay;
        } catch (_) {
          autoplay = true;
        }
      }
      if (!autoplay) return false;
      final recent = await ref.read(catalogueRepositoryProvider).recentCatalogue(limit: 20);
      final queued = state.queue.map((song) => song.id).toSet();
      final additions = recent
          .where((song) => song.isPlayable && !queued.contains(song.id))
          .take(5)
          .toList();
      if (additions.isEmpty) return false;
      state = state.copyWith(queue: [...state.queue, ...additions]);
      _rebuildShuffle();
      _persist();
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> _recordListening(Song song) async {
    try {
      await ref.read(libraryRepositoryProvider).recordPlayback(song.id, song.durationMs ?? 0, true);
    } catch (_) {
      // History is not critical to playback.
    }
  }

  Future<void> play() async {
    if (state.currentSong == null) return;
    await _engine.play();
    state = state.copyWith(isPlaying: true);
  }

  Future<void> pause() async {
    await _engine.pause();
    state = state.copyWith(isPlaying: false);
    _persist();
  }

  Future<void> togglePlayPause() async {
    if (state.isPlaying) {
      await pause();
    } else {
      await play();
    }
  }

  Future<void> seek(Duration position) async {
    await _engine.seek(position);
    state = state.copyWith(position: position);
  }

  Future<void> next() async {
    final nextIndex = _nextIndex();
    if (nextIndex != null) {
      state = state.copyWith(index: nextIndex);
      await _playCurrent();
    } else if (state.loopMode == LoopMode.all && state.queue.isNotEmpty) {
      state = state.copyWith(index: 0);
      await _playCurrent();
    }
  }

  Future<void> previous() async {
    if (state.position > const Duration(seconds: 3) || state.queue.isEmpty) {
      await seek(Duration.zero);
      return;
    }
    final index = state.index > 0 ? state.index - 1 : (state.loopMode == LoopMode.all ? state.queue.length - 1 : 0);
    state = state.copyWith(index: index);
    await _playCurrent();
  }

  void addToQueue(Song song) {
    state = state.copyWith(queue: [...state.queue, song]);
    _rebuildShuffle();
    _persist();
  }

  void playNext(Song song) {
    final queue = List<Song>.of(state.queue);
    final insertAt = queue.isEmpty ? 0 : (state.index + 1).clamp(0, queue.length);
    queue.insert(insertAt, song);
    state = state.copyWith(queue: queue, index: state.currentSong == null ? insertAt : state.index);
    _rebuildShuffle();
    _persist();
  }

  Future<void> removeAt(int index) async {
    if (index < 0 || index >= state.queue.length) return;
    final queue = List<Song>.of(state.queue)..removeAt(index);
    if (queue.isEmpty) {
      await clearQueue();
      return;
    }
    var newIndex = state.index;
    if (index < state.index) newIndex--;
    if (index == state.index) {
      newIndex = index < queue.length ? index : queue.length - 1;
      state = state.copyWith(queue: queue, index: newIndex);
      _rebuildShuffle();
      await _playCurrent();
    } else {
      state = state.copyWith(queue: queue, index: newIndex);
      _rebuildShuffle();
    }
    _persist();
  }

  void move(int from, int to) {
    if (from < 0 || from >= state.queue.length) return;
    final target = to.clamp(0, state.queue.length - 1);
    final queue = List<Song>.of(state.queue);
    final song = queue.removeAt(from);
    queue.insert(target, song);
    final currentId = state.currentSong?.id;
    var newIndex = state.index;
    if (currentId != null) {
      final found = queue.indexWhere((item) => item.id == currentId);
      if (found >= 0) newIndex = found;
    }
    state = state.copyWith(queue: queue, index: newIndex);
    _rebuildShuffle();
    _persist();
  }

  Future<void> clearQueue() async {
    await _engine.stop();
    _shuffleOrder = null;
    state = state.copyWith(
      queue: const [],
      index: 0,
      isPlaying: false,
      position: Duration.zero,
      duration: Duration.zero,
      clearError: true,
    );
    _persist();
  }

  /// Saves the queue, in order, as a new playlist owned by the signed-in user.
  Future<String?> saveQueueAsPlaylist(String name) async {
    final trimmed = name.trim();
    if (trimmed.isEmpty || state.queue.isEmpty) return null;
    final library = ref.read(libraryRepositoryProvider);
    final playlistId = await library.createPlaylist(trimmed);
    for (final song in state.queue) {
      await library.addSongToPlaylist(playlistId, song.id);
    }
    return playlistId;
  }

  void setShuffle(bool enabled) {
    state = state.copyWith(shuffle: enabled);
    if (enabled) {
      _rebuildShuffle();
    } else {
      _shuffleOrder = null;
    }
  }

  /// Shuffle order starts with the current track, then covers every other
  /// track once in random order.
  void _rebuildShuffle() {
    if (!state.shuffle) {
      _shuffleOrder = null;
      return;
    }
    final count = state.queue.length;
    if (count == 0) {
      _shuffleOrder = null;
      return;
    }
    final current = state.index.clamp(0, count - 1);
    final order = List<int>.generate(count, (i) => i)..remove(current);
    order.shuffle(ref.read(randomProvider));
    _shuffleOrder = [current, ...order];
  }

  void setLoopMode(LoopMode mode) {
    state = state.copyWith(loopMode: mode);
  }

  Future<void> setSpeed(double speed) async {
    final clamped = speed.clamp(0.5, 2.0);
    try {
      await _engine.setSpeed(clamped);
    } catch (_) {
      // The engine may not support speed changes in some states.
    }
    state = state.copyWith(speed: clamped);
  }

  void setCrossfade(Duration duration) {
    final clampedMs = duration.inMilliseconds.clamp(0, 12000);
    state = state.copyWith(crossfade: Duration(milliseconds: clampedMs));
  }

  /// Pauses playback when the timer ends. A null duration turns it off.
  void setSleepTimer(Duration? duration) {
    _sleepTimer?.cancel();
    _sleepTimer = null;
    if (duration == null) {
      state = state.copyWith(clearSleepTimer: true);
      return;
    }
    var remaining = duration;
    state = state.copyWith(sleepTimerRemaining: remaining);
    _sleepTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      remaining -= const Duration(seconds: 1);
      if (remaining <= Duration.zero) {
        timer.cancel();
        _sleepTimer = null;
        state = state.copyWith(clearSleepTimer: true);
        unawaited(pause());
      } else {
        state = state.copyWith(sleepTimerRemaining: remaining);
      }
    });
  }
}
