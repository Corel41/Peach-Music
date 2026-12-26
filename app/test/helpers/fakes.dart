import 'dart:async';

import 'package:peach_music/data/models/queue_item.dart';
import 'package:peach_music/data/models/song.dart';
import 'package:peach_music/data/repositories/catalogue_repository.dart';
import 'package:peach_music/data/repositories/download_repository.dart';
import 'package:peach_music/data/repositories/library_repository.dart';
import 'package:peach_music/data/repositories/playback_url_repository.dart';
import 'package:peach_music/services/audio_handler.dart';
import 'package:peach_music/services/playback_service.dart';

class FakeCatalogueRepository implements CatalogueRepository {
  FakeCatalogueRepository({
    this.results = const [],
    this.recent = const [],
    this.byArtist = const {},
  });

  final List<Song> results;
  final List<Song> recent;
  final Map<String, List<Song>> byArtist;
  final List<String> searchCalls = [];

  @override
  Future<List<Song>> search(String query, {int limit = 20, int offset = 0}) async {
    searchCalls.add(query);
    return results;
  }

  @override
  Future<List<Song>> recentCatalogue({int limit = 20}) async => recent.take(limit).toList();

  @override
  Future<Song?> getSong(String id) async {
    for (final song in [...results, ...recent]) {
      if (song.id == id) return song;
    }
    return null;
  }

  @override
  Future<List<Song>> songsByArtist(String artistId, {int limit = 10}) async =>
      (byArtist[artistId] ?? const []).take(limit).toList();
}

class FakePlaybackEngine implements PlaybackEngine {
  final List<String> loadedUrls = [];
  final List<Duration> seeks = [];
  int playCalls = 0;
  int pauseCalls = 0;
  int stopCalls = 0;
  double? speed;
  final StreamController<void> _completed = StreamController<void>.broadcast();
  final StreamController<Duration> _position = StreamController<Duration>.broadcast();
  final StreamController<Duration?> _duration = StreamController<Duration?>.broadcast();
  Duration _positionValue = Duration.zero;

  @override
  Future<void> loadUrl(String url, {String? title, String? artist, String? artworkUrl}) async {
    loadedUrls.add(url);
    _positionValue = Duration.zero;
  }

  @override
  Future<void> play() async {
    playCalls++;
  }

  @override
  Future<void> pause() async {
    pauseCalls++;
  }

  @override
  Future<void> seek(Duration position) async {
    seeks.add(position);
    _positionValue = position;
    _position.add(position);
  }

  @override
  Future<void> stop() async {
    stopCalls++;
  }

  @override
  Future<void> setSpeed(double value) async {
    speed = value;
  }

  @override
  Future<void> dispose() async {
    await _completed.close();
    await _position.close();
    await _duration.close();
  }

  @override
  Stream<void> get onCompleted => _completed.stream;

  @override
  Stream<Duration> get positionStream => _position.stream;

  @override
  Stream<Duration?> get durationStream => _duration.stream;

  @override
  Duration get position => _positionValue;

  void complete() => _completed.add(null);
}

class FakePlaybackUrlRepository implements PlaybackUrlRepository {
  FakePlaybackUrlRepository(this._urls);

  final Map<String, String> _urls;
  final List<String> calls = [];

  @override
  Future<String> getPlaybackUrl(String songId) async {
    calls.add(songId);
    final url = _urls[songId];
    if (url == null) throw const TrackNotAvailableException();
    return url;
  }
}

class FakeQueueStore implements QueueStore {
  QueueSnapshot? snapshot;
  final List<QueueSnapshot> saved = [];

  @override
  Future<QueueSnapshot?> load() async => snapshot;

  @override
  Future<void> save(QueueSnapshot value) async {
    snapshot = value;
    saved.add(value);
  }
}

/// In-memory LibraryApi that mirrors the SQL rules: one favourite per item,
/// cascade delete of playlist_songs, and explicit positions.
class InMemoryLibraryApi implements LibraryApi {
  InMemoryLibraryApi({
    this.userId = 'user-1',
    Map<String, Map<String, dynamic>>? songs,
    Map<String, Song>? songModels,
  }) : songs = songs ?? {
          for (final entry in (songModels ?? const <String, Song>{}).entries)
            entry.key: {if (entry.value.id.isNotEmpty) 'id': entry.value.id, 'title': entry.value.title, 'artist_name': entry.value.artistName, 'duration_ms': entry.value.durationMs},
        };

  final String? userId;
  final Map<String, Map<String, dynamic>> songs;
  final List<String> favorites = [];
  final List<Map<String, dynamic>> playlists = [];
  final List<Map<String, dynamic>> playlistSongs = [];
  final List<Map<String, dynamic>> historyRows = [];
  final List<List<String>> recordedListenings = [];
  int _sequence = 0;

  @override
  Future<String?> currentUserId() async => userId;

  @override
  Future<void> addFavorite(String itemType, String itemId) async {
    final key = '$itemType:$itemId';
    if (!favorites.contains(key)) favorites.add(key);
  }

  @override
  Future<void> removeFavorite(String itemType, String itemId) async {
    favorites.remove('$itemType:$itemId');
  }

  @override
  Future<List<Map<String, dynamic>>> listFavoriteRows(String itemType) async {
    return [
      for (final key in favorites.reversed)
        if (key.startsWith('$itemType:')) {'item_id': key.substring(itemType.length + 1)},
    ];
  }

  @override
  Future<Map<String, dynamic>> insertPlaylist(Map<String, dynamic> row) async {
    final id = 'pl-${++_sequence}';
    final stored = {'id': id, ...row};
    playlists.add(stored);
    return Map<String, dynamic>.from(stored);
  }

  @override
  Future<void> updatePlaylist(String id, Map<String, dynamic> patch) async {
    final playlist = playlists.firstWhere((row) => row['id'] == id);
    playlist.addAll(patch);
  }

  @override
  Future<void> deletePlaylistRow(String id) async {
    playlists.removeWhere((row) => row['id'] == id);
    // ON DELETE CASCADE on playlist_songs.
    playlistSongs.removeWhere((row) => row['playlist_id'] == id);
  }

  @override
  Future<Map<String, dynamic>?> playlistRow(String id) async {
    for (final row in playlists) {
      if (row['id'] == id) {
        return {
          ...row,
          'playlist_songs': [
            {'count': playlistSongs.where((song) => song['playlist_id'] == id).length},
          ],
        };
      }
    }
    return null;
  }

  @override
  Future<List<Map<String, dynamic>>> listPlaylistRows() async {
    return [
      for (final row in playlists.reversed)
        {
          ...row,
          'playlist_songs': [
            {'count': playlistSongs.where((song) => song['playlist_id'] == row['id']).length},
          ],
        },
    ];
  }

  @override
  Future<List<Map<String, dynamic>>> listPlaylistSongRows(String playlistId) async {
    final rows = playlistSongs.where((row) => row['playlist_id'] == playlistId).toList()
      ..sort((a, b) => (a['position'] as int).compareTo(b['position'] as int));
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  @override
  Future<void> insertPlaylistSong(Map<String, dynamic> row) async {
    playlistSongs.add(Map<String, dynamic>.from(row));
  }

  @override
  Future<void> deletePlaylistSong(String playlistId, String songId) async {
    playlistSongs.removeWhere((row) => row['playlist_id'] == playlistId && row['song_id'] == songId);
  }

  @override
  Future<void> updatePlaylistSongPosition(String playlistId, String songId, int position) async {
    final row = playlistSongs.firstWhere(
      (item) => item['playlist_id'] == playlistId && item['song_id'] == songId,
    );
    row['position'] = position;
  }

  @override
  Future<List<Map<String, dynamic>>> listHistoryRows({int limit = 100}) async {
    final rows = List<Map<String, dynamic>>.of(historyRows)
      ..sort((a, b) => (b['played_at'] as String).compareTo(a['played_at'] as String));
    return rows.take(limit).toList();
  }

  @override
  Stream<List<Map<String, dynamic>>> watchHistoryRows() async* {
    yield await listHistoryRows();
  }

  @override
  Future<void> callRecordListening(String songId, int msPlayed, bool completed) async {
    recordedListenings.add([songId, '$msPlayed', '$completed']);
    historyRows.add({
      'id': 'h-${historyRows.length + 1}',
      'song_id': songId,
      'played_at': DateTime.now().toUtc().toIso8601String(),
      'completed': completed,
    });
  }

  @override
  Future<List<Map<String, dynamic>>> songsByIds(List<String> ids) async {
    return [
      for (final id in ids)
        if (songs.containsKey(id)) Map<String, dynamic>.from(songs[id]!),
    ];
  }

  final List<String> followedArtists = [];

  @override
  Future<List<String>> followedArtistIds() async => List.of(followedArtists);
}

/// In-memory DownloadApi. Rows keep the embedded song shape used by
/// Download.fromRow.
class InMemoryDownloadApi implements DownloadApi {
  InMemoryDownloadApi({this.userId = 'user-1', Map<String, Map<String, dynamic>>? songs})
      : songs = songs ?? {
          's1': {'id': 's1', 'title': 'Tumaini', 'artist_name': 'Sauti Band', 'duration_ms': 200000},
        };

  final String? userId;
  final Map<String, Map<String, dynamic>> songs;
  final List<Map<String, dynamic>> rows = [];
  int _sequence = 0;

  Map<String, dynamic> _withSong(Map<String, dynamic> row) {
    final song = songs[row['song_id']];
    return {
      ...row,
      if (song != null) 'songs': Map<String, dynamic>.from(song),
    };
  }

  @override
  Future<String?> currentUserId() async => userId;

  @override
  Future<Map<String, dynamic>> upsertDownload(Map<String, dynamic> row) async {
    final index = rows.indexWhere(
      (item) => item['user_id'] == row['user_id'] && item['song_id'] == row['song_id'],
    );
    if (index >= 0) {
      rows[index] = {...rows[index], ...row};
      return _withSong(rows[index]);
    }
    final stored = {'id': 'dl-${++_sequence}', ...row};
    rows.add(stored);
    return _withSong(stored);
  }

  @override
  Future<Map<String, dynamic>> updateDownload(String id, Map<String, dynamic> patch) async {
    final index = rows.indexWhere((item) => item['id'] == id);
    if (index < 0) throw StateError('download not found');
    rows[index] = {...rows[index], ...patch};
    return _withSong(rows[index]);
  }

  @override
  Future<Map<String, dynamic>?> rowForSong(String userId, String songId) async {
    for (final row in rows) {
      if (row['user_id'] == userId && row['song_id'] == songId) return _withSong(row);
    }
    return null;
  }

  @override
  Future<Map<String, dynamic>?> rowById(String id) async {
    for (final row in rows) {
      if (row['id'] == id) return _withSong(row);
    }
    return null;
  }

  @override
  Future<List<Map<String, dynamic>>> rowsForUser(String userId) async {
    return [
      for (final row in rows.reversed)
        if (row['user_id'] == userId) _withSong(row),
    ];
  }

  @override
  Future<void> deleteRow(String id) async {
    rows.removeWhere((row) => row['id'] == id);
  }
}
