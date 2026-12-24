import 'dart:convert';

import 'package:crypto/crypto.dart';

/// Recording identity, kept in parity with worker/src/identity.ts through
/// shared/recording_key_vectors.json.
enum RecordingVersion { original, remix, live, remaster, edit, acoustic }

final _noiseParen = RegExp(
  r'[\(\[]\s*(official\s+(?:music\s+)?(?:video|audio)|lyrics?(?:\s+video)?|hd|hq|audio|video|visualizer|mv)\s*[\)\]]',
  caseSensitive: false,
);
final _noiseSuffix = RegExp(
  r'\s*[-–—|]\s*(official\s+(?:music\s+)?(?:video|audio)|lyrics?|hd|hq|audio)\s*$',
  caseSensitive: false,
);
final _apostrophes = RegExp("['’`]");
final _whitespace = RegExp(r'\s+');
final _nonAsciiPunctuation = RegExp(r'[\u0080-\u00BF\u00D7\u00F7\u2000-\u206F\u3000-\u303F]');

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
  'ŵ': 'w', 'ý': 'y', 'ÿ': 'y', 'ŷ': 'y', 'ź': 'z', 'ż': 'z', 'ž': 'z',
};

String _stripDiacritics(String input) {
  final buffer = StringBuffer();
  for (final rune in input.runes) {
    final char = String.fromCharCode(rune);
    final lower = char.toLowerCase();
    if (_diacritics.containsKey(lower)) {
      buffer.write(_diacritics[lower]);
    } else if (rune >= 0x0300 && rune <= 0x036F) {
      // Combining mark: dropped, like NFKD + strip in the worker.
    } else {
      buffer.write(lower);
    }
  }
  return buffer.toString();
}

String _keepLettersAndDigits(String input) {
  final buffer = StringBuffer();
  for (final rune in input.runes) {
    final isAsciiLetter = (rune >= 0x61 && rune <= 0x7A);
    final isDigit = rune >= 0x30 && rune <= 0x39;
    final isSpace = rune == 0x20 || rune == 0x09 || rune == 0x0A || rune == 0x0D;
    final char = String.fromCharCode(rune);
    final isNonAsciiPunctuation = rune > 0x7F && _nonAsciiPunctuation.hasMatch(char);
    if (isAsciiLetter || isDigit || isSpace) {
      buffer.write(char);
    } else if (rune > 0x7F && !isNonAsciiPunctuation) {
      // Letters in non-Latin scripts (for example CJK or Cyrillic) stay.
      buffer.write(char);
    } else {
      buffer.write(' ');
    }
  }
  return buffer.toString();
}

/// Lowercases, removes diacritics and noise tags, collapses whitespace.
/// "feat." remains in the title as plain words.
String normalizeText(String input) {
  var text = _stripDiacritics(input);
  text = text.replaceAll(_noiseParen, ' ');
  text = text.replaceAll(_noiseSuffix, ' ');
  text = text.replaceAll(_apostrophes, '');
  text = _keepLettersAndDigits(text);
  text = text.replaceAll(_whitespace, ' ').trim();
  return text;
}

/// Rounds to the nearest 2 seconds. A null or invalid duration is "unknown".
String durationBucket(int? ms) {
  if (ms == null || ms.isNaN || ms.isInfinite) return 'unknown';
  final rounded = (ms / 2000).round() * 2;
  return '${rounded < 0 ? 0 : rounded}s';
}

/// SHA-256 hex of normalizedTitle|normalizedArtist|durationBucket|version.
String recordingKey({
  required String title,
  required String artistName,
  int? durationMs,
  RecordingVersion version = RecordingVersion.original,
}) {
  final bucket = durationMs == null ? 'unknown' : durationBucket(durationMs);
  final preimage = [
    normalizeText(title),
    normalizeText(artistName),
    bucket,
    version.name,
  ].join('|');
  return sha256.convert(utf8.encode(preimage)).toString();
}
