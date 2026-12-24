import 'dart:async';

import 'package:audio_service/audio_service.dart';
import 'package:audio_session/audio_session.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:just_audio/just_audio.dart';

/// The small player surface the playback controller talks to. Tests inject a
/// fake implementation of this interface.
abstract class PlaybackEngine {
  Future<void> loadUrl(String url, {String? title, String? artist, String? artworkUrl});

  Future<void> play();

  Future<void> pause();

  Future<void> seek(Duration position);

  Future<void> stop();

  Future<void> setSpeed(double speed);

  Future<void> dispose();

  /// Fires each time the current track reaches its end.
  Stream<void> get onCompleted;

  Stream<Duration> get positionStream;

  Stream<Duration?> get durationStream;

  Duration get position;
}

/// Overridden in main.dart with the AudioService handler. Tests override it
/// with a fake engine.
final playbackEngineProvider = Provider<PlaybackEngine>((ref) {
  throw StateError('playbackEngineProvider must be overridden with PeachAudioHandler');
});

/// Background audio handler: just_audio player plus audio_service notification
/// and media controls. Handles audio focus, interruptions and noisy output.
class PeachAudioHandler extends BaseAudioHandler with SeekHandler implements PlaybackEngine {
  PeachAudioHandler({AudioPlayer? player}) : _player = player ?? AudioPlayer() {
    unawaited(_init());
  }

  final AudioPlayer _player;
  final StreamController<void> _completedController = StreamController<void>.broadcast();
  StreamSubscription<PlayerState>? _stateSubscription;

  Future<void> _init() async {
    try {
      final session = await AudioSession.instance;
      await session.configure(const AudioSessionConfiguration.music());
      session.becomingNoisyEventStream.listen((_) {
        unawaited(pause());
      });
      session.interruptionEventStream.listen((event) {
        if (event.begin) {
          if (event.type == AudioInterruptionType.duck) {
            unawaited(_player.setVolume(0.3));
          } else {
            unawaited(pause());
          }
        } else {
          unawaited(_player.setVolume(1.0));
          if (event.type == AudioInterruptionType.pause || event.type == AudioInterruptionType.unknown) {
            unawaited(play());
          }
        }
      });
    } catch (_) {
      // Audio focus setup is best effort (for example on unsupported platforms).
    }
    _stateSubscription = _player.playerStateStream.listen((playerState) {
      _broadcast(playerState);
      if (playerState.processingState == ProcessingState.completed) {
        _completedController.add(null);
      }
    });
  }

  void _broadcast(PlayerState state) {
    playbackState.add(playbackState.value.copyWith(
      controls: [
        if (state.playing) MediaControl.pause() else MediaControl.play(),
        MediaControl.stop(),
      ],
      systemActions: const {MediaAction.seek},
      androidCompactActionIndices: const [0, 1],
      processingState: switch (state.processingState) {
        ProcessingState.idle => AudioProcessingState.idle,
        ProcessingState.loading => AudioProcessingState.loading,
        ProcessingState.buffering => AudioProcessingState.buffering,
        ProcessingState.ready => AudioProcessingState.ready,
        ProcessingState.completed => AudioProcessingState.completed,
      },
      playing: state.playing,
      updatePosition: _player.position,
      bufferedPosition: _player.bufferedPosition,
      speed: _player.speed,
    ));
  }

  @override
  Future<void> loadUrl(String url, {String? title, String? artist, String? artworkUrl}) async {
    mediaItem.add(MediaItem(
      id: url,
      title: title ?? 'Peach Music',
      artist: artist,
      artUri: artworkUrl == null ? null : Uri.tryParse(artworkUrl),
    ));
    await _player.setUrl(url);
  }

  @override
  Future<void> play() => _player.play();

  @override
  Future<void> pause() => _player.pause();

  @override
  Future<void> seek(Duration position) => _player.seek(position);

  @override
  Future<void> stop() async {
    await _player.stop();
    await super.stop();
  }

  @override
  Future<void> setSpeed(double speed) => _player.setSpeed(speed);

  @override
  Duration get position => _player.position;

  @override
  Stream<void> get onCompleted => _completedController.stream;

  @override
  Stream<Duration> get positionStream => _player.positionStream;

  @override
  Stream<Duration?> get durationStream => _player.durationStream;

  @override
  Future<void> dispose() async {
    await _stateSubscription?.cancel();
    await _player.dispose();
    await _completedController.close();
  }
}
