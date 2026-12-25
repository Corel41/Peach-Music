import '../../data/models/import_track.dart';
import '../../data/models/song.dart';

/// Matching helpers that turn a YouTube song row into a Peach catalogue song.
/// Pure functions so they can be tested without Flutter plugins.

const _diacritics = <String, String>{
  'à': 'a', 'á': 'a', 'â': 'a', 'ã': 'a', 'ä': 'a', 'å': 'a', 'ā': 'a', 'ă': 'a', 'ą': 'a',
  'ç': 'c', 'ć': 'c', 'č': 'c', 'ď': 'd', 'đ': 'd',
  'è': 'e', 'é': 'e', 'ê': 'e', 'ë': 'e', 'ē': 'e', 'ė': 'e', 'ę': 'e', 'ě': 'e',
  'ğ': 'g', 'ĝ': 'g', 'ġ': 'g',
  'ì': 'i', 'í': 'i', 'î': 'i', 'ï': 'i', 'ĩ': 'i', 'ī': 'i', 'į': 'i', 'ı': 'i',
  'ł': 'l', 'ĺ': 'l', 'ļ': 'l', 'ľ': 'l',
  'ñ': 'n', 'ń': 'n', 'ņ': 'n', 'ň': 'n',
  'ò': 'o', 'ó': 'o', 'ô': 'o', 'õ': 'o', 'ö': 'o', 'ø': 'o', 'ō': 'o', 'ő': 'o',
  'ŕ': 'r', 'ř': 'r',
  'ś': 's', 'š': 's', 'ş': 's', 'ș': 's', 'ß': 'ss',
  'ţ': 't', 'ť': 't', 'ț': 't', 'ŧ': 't',
  'ù': 'u', 'ú': 'u', 'û': 'u', 'ü': 'u', 'ũ': 'u', 'ū': 'u', 'ů': 'u', 'ű': 'u', 'ų': 'u',
  'ŵ': 'w', 'ý': 'y', 'ÿ': 'y', 'ŷ': 'y',
  'ź': 'z', 'ż': 'z', 'ž': 'z',
};

/// Lowercase letters and digits only, with spaces between words.
String normalizeForMatch(String value) {
  final buffer = StringBuffer();
  for (final rune in value.toLowerCase().runes) {
    final char = String.fromCharCode(rune);
    final mapped = _diacritics[char];
    if (mapped != null) {
      buffer.write(mapped);
    } else if ((rune >= 0x61 && rune <= 0x7a) || (rune >= 0x30 && rune <= 0x39)) {
      buffer.write(char);
    } else {
      buffer.write(' ');
    }
  }
  return buffer.toString().replaceAll(RegExp(r'\s+'), ' ').trim();
}

final _noiseParen = RegExp(
  r'[\(\[]\s*(official\s+(?:music\s+)?(?:video|audio)|official|lyrics?(?:\s+video)?|audio|video|visualizer|music\s+video|m/?v|hd|hq|4k|explicit|clean)\s*[\)\]]',
  caseSensitive: false,
);
final _noiseAfterPipe = RegExp(
  r'\s*[|–—]\s*(official\s+(?:music\s+)?(?:video|audio)|lyrics?(?:\s+video)?|visualizer).*$',
  caseSensitive: false,
);
final _topicSuffix = RegExp(r'\s*-\s*Topic\s*$', caseSensitive: false);

/// Removes YouTube title noise such as "(Official Video)" for matching.
String cleanImportTitle(String title) {
  var cleaned = title.replaceAll(_noiseParen, ' ');
  cleaned = cleaned.replaceAll(_noiseAfterPipe, ' ');
  cleaned = cleaned.replaceAll(RegExp(r'\s+'), ' ').trim();
  return cleaned.isEmpty ? title.trim() : cleaned;
}

/// Removes the " - Topic" suffix YouTube adds to auto-generated channels.
String cleanImportArtist(String artist) {
  return artist.replaceAll(_topicSuffix, '').trim();
}

bool _containsTitle(String a, String b) {
  if (a.length < 4 || b.length < 4) return false;
  final shorter = a.length <= b.length ? a : b;
  final longer = a.length <= b.length ? b : a;
  return longer.contains(shorter) && shorter.length / longer.length >= 0.6;
}

/// Picks the best playable catalogue song for an imported row, or null.
Song? bestCatalogueMatch(ImportTrack track, List<Song> candidates) {
  final wantedTitle = normalizeForMatch(cleanImportTitle(track.title));
  final wantedArtist = normalizeForMatch(cleanImportArtist(track.artist));
  if (wantedTitle.isEmpty) return null;

  Song? best;
  var bestScore = 0;
  for (final song in candidates) {
    if (!song.isPlayable) continue;
    final songTitle = normalizeForMatch(song.title);
    final songArtist = normalizeForMatch(song.artistName);
    var score = 0;

    if (songTitle == wantedTitle) {
      score += 60;
    } else if (_containsTitle(songTitle, wantedTitle)) {
      score += 40;
    } else {
      continue;
    }

    if (wantedArtist.isNotEmpty) {
      if (songArtist == wantedArtist) {
        score += 30;
      } else if (songArtist.contains(wantedArtist) || wantedArtist.contains(songArtist)) {
        score += 20;
      } else {
        final songWords = songArtist.split(' ').where((w) => w.length > 1).toSet();
        final wantedWords = wantedArtist.split(' ').where((w) => w.length > 1);
        if (wantedWords.any(songWords.contains)) score += 10;
      }
    } else {
      score += 10;
    }

    final wantedMs = track.durationMs;
    final songMs = song.durationMs;
    if (wantedMs != null && songMs != null) {
      final diff = (wantedMs - songMs).abs();
      if (diff <= 5000) {
        score += 10;
      } else if (diff > 45000) {
        score -= 10;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      best = song;
    }
  }
  return bestScore >= 40 ? best : null;
}
