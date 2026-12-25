import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

final lyricsServiceProvider = Provider<LyricsService>((ref) {
  return LyricsService(
    Dio(
      BaseOptions(
        baseUrl: 'https://lrclib.net',
        connectTimeout: const Duration(seconds: 8),
        receiveTimeout: const Duration(seconds: 8),
        headers: const {
          'User-Agent': 'PeachMusic (https://github.com/Corel41/Peach-Music)',
          'Accept': 'application/json',
        },
        validateStatus: (status) => status != null && status < 500,
      ),
    ),
  );
});

class LyricsLine {
  const LyricsLine({required this.time, required this.text});

  final Duration time;
  final String text;
}

class Lyrics {
  const Lyrics({this.plain = '', this.lines = const [], this.instrumental = false});

  final String plain;
  final List<LyricsLine> lines;
  final bool instrumental;

  bool get hasSynced => lines.isNotEmpty;
  bool get hasText => hasSynced || plain.trim().isNotEmpty;

  /// Index of the line that is playing at [position], or -1 before the first line.
  int activeIndex(Duration position) {
    if (lines.isEmpty) return -1;
    var active = -1;
    final ms = position.inMilliseconds;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i].time.inMilliseconds <= ms + 150) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }
}

final _timeTag = RegExp(r'\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]');
final _wordTag = RegExp(r'<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>');

/// Reads synced LRC text into timed lines, sorted by time. Metadata tags such
/// as [ar:...] and [offset:...] are ignored.
List<LyricsLine> parseLrc(String lrc) {
  final lines = <LyricsLine>[];
  for (final raw in lrc.split(RegExp(r'\r?\n'))) {
    final matches = _timeTag.allMatches(raw).toList();
    if (matches.isEmpty) continue;
    final text = raw.replaceAll(_timeTag, '').replaceAll(_wordTag, '').trim();
    if (text.isEmpty) continue;
    for (final match in matches) {
      final minutes = int.parse(match.group(1)!);
      final seconds = int.parse(match.group(2)!);
      final fraction = match.group(3);
      var millis = 0;
      if (fraction != null) {
        if (fraction.length == 1) {
          millis = int.parse(fraction) * 100;
        } else if (fraction.length == 2) {
          millis = int.parse(fraction) * 10;
        } else {
          millis = int.parse(fraction.substring(0, 3));
        }
      }
      lines.add(
        LyricsLine(
          time: Duration(minutes: minutes, seconds: seconds, milliseconds: millis),
          text: text,
        ),
      );
    }
  }
  lines.sort((a, b) => a.time.compareTo(b.time));
  return lines;
}

/// Finds lyrics from LRCLIB (free, no key). No account is needed.
class LyricsService {
  LyricsService(this._dio);

  final Dio _dio;
  final Map<String, Lyrics?> _cache = {};

  String _key(String title, String artist, int? durationMs) {
    final seconds = durationMs == null ? '' : durationMs ~/ 1000;
    return '${title.trim().toLowerCase()}|${artist.trim().toLowerCase()}|$seconds';
  }

  Future<Lyrics?> fetch({
    required String title,
    required String artist,
    int? durationMs,
  }) async {
    final key = _key(title, artist, durationMs);
    if (_cache.containsKey(key)) return _cache[key];
    Lyrics? result;
    try {
      if (durationMs != null && durationMs > 0) {
        result = await _getExact(title, artist, durationMs);
      }
      result ??= await _search(title, artist, durationMs);
    } catch (_) {
      result = null;
    }
    _cache[key] = result;
    return result;
  }

  Future<Lyrics?> _getExact(String title, String artist, int durationMs) async {
    final response = await _dio.get<dynamic>(
      '/api/get',
      queryParameters: {
        'track_name': title,
        'artist_name': artist,
        'duration': durationMs ~/ 1000,
      },
    );
    if (response.statusCode != 200) return null;
    return _fromRecord(response.data);
  }

  Future<Lyrics?> _search(String title, String artist, int? durationMs) async {
    final response = await _dio.get<dynamic>(
      '/api/search',
      queryParameters: {
        'track_name': title,
        if (artist.trim().isNotEmpty) 'artist_name': artist,
      },
    );
    if (response.statusCode != 200 || response.data is! List) return null;
    final records = (response.data as List).whereType<Map>().toList();
    final candidates = <Map>[];
    for (final record in records) {
      final recordMs = (record['duration'] as num?)?.toInt();
      if (durationMs != null && durationMs > 0 && recordMs != null) {
        if ((recordMs * 1000 - durationMs).abs() > 3000) continue;
      }
      candidates.add(record);
    }
    // Prefer synced lyrics, then plain lyrics.
    candidates.sort((a, b) {
      final aSynced = (a['syncedLyrics'] as String?)?.trim().isNotEmpty == true ? 0 : 1;
      final bSynced = (b['syncedLyrics'] as String?)?.trim().isNotEmpty == true ? 0 : 1;
      return aSynced.compareTo(bSynced);
    });
    for (final record in candidates) {
      final lyrics = _fromRecord(record);
      if (lyrics != null) return lyrics;
    }
    return null;
  }

  Lyrics? _fromRecord(dynamic data) {
    if (data is! Map) return null;
    final instrumental = data['instrumental'] == true;
    final plain = (data['plainLyrics'] as String?)?.trim() ?? '';
    final syncedRaw = (data['syncedLyrics'] as String?)?.trim() ?? '';
    final lines = syncedRaw.isEmpty ? const <LyricsLine>[] : parseLrc(syncedRaw);
    final lyrics = Lyrics(plain: plain, lines: lines, instrumental: instrumental);
    if (instrumental || lyrics.hasText) return lyrics;
    return null;
  }
}
