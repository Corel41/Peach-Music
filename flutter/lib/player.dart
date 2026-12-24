import 'package:flutter/foundation.dart';
import 'data.dart';

// Minimal playback model (v0.0.0001). Real audio uses just_audio +
// audio_service per the spec; here we model transport state for the UI.
class PlayerModel extends ChangeNotifier {
  Track? _current;
  bool _playing = false;
  int _progress = 0; // seconds
  int _pos = 0;
  final List<Track> _queue;

  PlayerModel(this._queue);

  Track? get current => _current;
  bool get isPlaying => _playing;
  int get progress => _progress;
  int get duration => _current?.duration ?? 1;
  List<Track> get queue => _queue;

  void playTrack(Track t) {
    _current = t;
    final i = _queue.indexWhere((e) => e.id == t.id);
    _pos = i >= 0 ? i : 0;
    _progress = 0;
    _playing = true;
    notifyListeners();
  }

  void toggle() {
    if (_current == null) {
      if (_queue.isEmpty) return;
      _current = _queue.first;
      _pos = 0;
      _progress = 0;
    }
    _playing = !_playing;
    notifyListeners();
  }

  void next() {
    if (_queue.isEmpty) return;
    if (_pos < _queue.length - 1) {
      _pos++;
      _current = _queue[_pos];
      _progress = 0;
      _playing = true;
    } else {
      _playing = false;
    }
    notifyListeners();
  }

  void prev() {
    if (_current != null && _progress > 3) {
      _progress = 0;
      notifyListeners();
      return;
    }
    if (_queue.isEmpty) return;
    _pos = _pos > 0 ? _pos - 1 : 0;
    _current = _queue[_pos];
    _progress = 0;
    _playing = true;
    notifyListeners();
  }

  void seek(int sec) {
    _progress = sec.clamp(0, duration);
    notifyListeners();
  }

  void tick() {
    if (!_playing || _current == null) return;
    if (_progress + 1 >= _current!.duration) {
      next();
      return;
    }
    _progress++;
    notifyListeners();
  }
}
