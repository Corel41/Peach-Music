import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:peach_music/core/theme.dart';

void main() {
  test('peachTheme uses the spec brand tokens', () {
    final theme = peachTheme();
    expect(theme.colorScheme.primary, const Color(0xFFFF9B79));
    expect(theme.colorScheme.secondary, const Color(0xFFFFC3A9));
    expect(theme.colorScheme.tertiary, const Color(0xFFF47759));
    expect(theme.scaffoldBackgroundColor, const Color(0xFF101014));
    expect(theme.colorScheme.surface, const Color(0xFF24242C));
    expect(theme.colorScheme.error, const Color(0xFFF27777));
    expect(theme.brightness, Brightness.dark);
    expect(theme.textTheme.bodyMedium?.fontFamily, 'Manrope');
  });

  test('PeachColors exposes every spec token', () {
    expect(PeachColors.peachOrange, const Color(0xFFFF9B79));
    expect(PeachColors.softPeach, const Color(0xFFFFC3A9));
    expect(PeachColors.deepPeach, const Color(0xFFF47759));
    expect(PeachColors.background, const Color(0xFF101014));
    expect(PeachColors.secondaryBackground, const Color(0xFF19191F));
    expect(PeachColors.elevatedSurface, const Color(0xFF24242C));
    expect(PeachColors.secondaryText, const Color(0xFFA4A4AE));
    expect(PeachColors.mutedText, const Color(0xFF70707B));
    expect(PeachColors.success, const Color(0xFF69C995));
    expect(PeachColors.error, const Color(0xFFF27777));
  });
}
