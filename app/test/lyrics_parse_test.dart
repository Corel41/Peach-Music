import 'package:flutter_test/flutter_test.dart';
import 'package:peach_music/services/lyrics_service.dart';

void main() {
  group('parseLrc', () {
    test('reads timed lines in order and ignores metadata', () {
      const lrc = '[ar:Peach Artist]\n[ti:Peach Song]\n[00:12.50]First line\n[00:05.00]Second line\n[01:02.123]Third line';
      final lines = parseLrc(lrc);
      expect(lines.length, 3);
      expect(lines[0].text, 'Second line');
      expect(lines[0].time, const Duration(seconds: 5));
      expect(lines[1].text, 'First line');
      expect(lines[1].time, const Duration(seconds: 12, milliseconds: 500));
      expect(lines[2].text, 'Third line');
      expect(lines[2].time, const Duration(minutes: 1, seconds: 2, milliseconds: 123));
    });

    test('handles one, two and three digit fractions', () {
      final lines = parseLrc('[00:01.5]A\n[00:02.25]B\n[00:03.125]C');
      expect(lines[0].time, const Duration(seconds: 1, milliseconds: 500));
      expect(lines[1].time, const Duration(seconds: 2, milliseconds: 250));
      expect(lines[2].time, const Duration(seconds: 3, milliseconds: 125));
    });

    test('splits a line with several time tags', () {
      final lines = parseLrc('[00:10.00][00:30.00]Chorus');
      expect(lines.length, 2);
      expect(lines[0].text, 'Chorus');
      expect(lines[1].time, const Duration(seconds: 30));
    });

    test('removes word timing tags and skips empty lines', () {
      final lines = parseLrc('[00:04.00]<00:04.00>Hello <00:04.50>world\n[00:08.00]\n');
      expect(lines.length, 1);
      expect(lines[0].text, 'Hello world');
    });

    test('plain text gives no synced lines', () {
      expect(parseLrc('Just words\nNo time tags'), isEmpty);
    });
  });

  group('Lyrics.activeIndex', () {
    final lyrics = Lyrics(
      lines: const [
        LyricsLine(time: Duration(seconds: 5), text: 'One'),
        LyricsLine(time: Duration(seconds: 10), text: 'Two'),
        LyricsLine(time: Duration(seconds: 20), text: 'Three'),
      ],
    );

    test('returns -1 before the first line', () {
      expect(lyrics.activeIndex(const Duration(seconds: 2)), -1);
    });

    test('returns the line that is playing', () {
      expect(lyrics.activeIndex(const Duration(seconds: 5)), 0);
      expect(lyrics.activeIndex(const Duration(seconds: 14)), 1);
      expect(lyrics.activeIndex(const Duration(seconds: 55)), 2);
    });

    test('plain only lyrics has no synced lines', () {
      const plain = Lyrics(plain: 'Some words');
      expect(plain.hasSynced, isFalse);
      expect(plain.hasText, isTrue);
      expect(plain.activeIndex(const Duration(seconds: 10)), -1);
    });
  });
}
