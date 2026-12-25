import 'package:flutter_test/flutter_test.dart';
import 'package:peach_music/data/models/import_track.dart';
import 'package:peach_music/data/models/song.dart';
import 'package:peach_music/features/import/track_match.dart';

Song _song(
  String id,
  String title,
  String artist, {
  int? durationMs,
  bool isPublished = true,
  bool assetReady = true,
}) {
  return Song(
    id: id,
    title: title,
    artistName: artist,
    durationMs: durationMs,
    isPublished: isPublished,
    assetReady: assetReady,
  );
}

void main() {
  group('cleanImportTitle', () {
    test('removes common video noise', () {
      expect(cleanImportTitle('Peach Song (Official Video)'), 'Peach Song');
      expect(cleanImportTitle('Peach Song [Official Music Video]'), 'Peach Song');
      expect(cleanImportTitle('Peach Song (Lyrics)'), 'Peach Song');
      expect(cleanImportTitle('Peach Song (Audio)'), 'Peach Song');
      expect(cleanImportTitle('Peach Song | Official Audio'), 'Peach Song');
      expect(cleanImportTitle('Peach Song (Official Video) [HD]'), 'Peach Song');
    });

    test('keeps normal words in brackets that are part of the title', () {
      expect(cleanImportTitle('Peach Song (Live at Home)'), 'Peach Song (Live at Home)');
    });
  });

  group('cleanImportArtist', () {
    test('removes the Topic suffix', () {
      expect(cleanImportArtist('Peach Band - Topic'), 'Peach Band');
      expect(cleanImportArtist('Peach Band'), 'Peach Band');
    });
  });

  group('normalizeForMatch', () {
    test('lowercases and removes accents and punctuation', () {
      expect(normalizeForMatch('Café  Déjà-Vu!'), 'cafe deja vu');
      expect(normalizeForMatch('PEACH'), 'peach');
    });
  });

  group('bestCatalogueMatch', () {
    final catalogue = [
      _song('1', 'Peach Song', 'Peach Band', durationMs: 200000),
      _song('2', 'Peach Song', 'Other Band', durationMs: 200000),
      _song('3', 'Not Playable', 'Peach Band', isPublished: false),
    ];

    test('matches title, artist and close duration', () {
      const track = ImportTrack(
        videoId: 'abc',
        title: 'Peach Song (Official Video)',
        artist: 'Peach Band - Topic',
        durationMs: 202000,
      );
      final match = bestCatalogueMatch(track, catalogue);
      expect(match?.id, '1');
    });

    test('skips songs that cannot play', () {
      const track = ImportTrack(videoId: 'x', title: 'Not Playable', artist: 'Peach Band');
      expect(bestCatalogueMatch(track, catalogue), isNull);
    });

    test('returns null for an unrelated title', () {
      const track = ImportTrack(videoId: 'x', title: 'Completely Different', artist: 'Peach Band');
      expect(bestCatalogueMatch(track, catalogue), isNull);
    });

    test('handles an empty catalogue', () {
      const track = ImportTrack(videoId: 'x', title: 'Peach Song', artist: 'Peach Band');
      expect(bestCatalogueMatch(track, const []), isNull);
    });

    test('works without a duration', () {
      const track = ImportTrack(videoId: 'x', title: 'Peach Song', artist: 'Other Band');
      expect(bestCatalogueMatch(track, catalogue)?.id, '2');
    });
  });
}
