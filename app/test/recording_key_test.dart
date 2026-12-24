import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:peach_music/core/recording_key.dart';

void main() {
  test('recordingKey matches every shared vector', () {
    final raw = File('shared/recording_key_vectors.json').readAsStringSync();
    final data = jsonDecode(raw) as Map<String, dynamic>;
    final vectors = (data['vectors'] as List).cast<Map<String, dynamic>>();
    expect(vectors, isNotEmpty);

    for (final vector in vectors) {
      final input = vector['input'] as Map<String, dynamic>;
      final versionName = (input['version'] as String?) ?? 'original';
      final version = RecordingVersion.values.firstWhere((v) => v.name == versionName);
      final key = recordingKey(
        title: input['title'] as String,
        artistName: input['artistName'] as String,
        durationMs: (input['durationMs'] as num?)?.toInt(),
        version: version,
      );
      expect(key, vector['expected'], reason: vector['name'] as String);
    }
  });

  test('normalizeText removes noise tags but keeps feat', () {
    expect(normalizeText('TUMAINI (Official Audio)'), 'tumaini');
    expect(normalizeText('Song (feat. A.B.)'), 'song feat a b');
    expect(normalizeText('Café!'), 'cafe');
    expect(durationBucket(200900), '200s');
    expect(durationBucket(12345), '12s');
    expect(durationBucket(null), 'unknown');
  });
}
