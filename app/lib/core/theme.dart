import 'package:flutter/material.dart';

/// Brand tokens from the Peach Music spec.
class PeachColors {
  static const peachOrange = Color(0xFFFF9B79);
  static const softPeach = Color(0xFFFFC3A9);
  static const deepPeach = Color(0xFFF47759);
  static const background = Color(0xFF101014);
  static const secondaryBackground = Color(0xFF19191F);
  static const elevatedSurface = Color(0xFF24242C);
  static const primaryText = Color(0xFFFFFFFF);
  static const secondaryText = Color(0xFFA4A4AE);
  static const mutedText = Color(0xFF70707B);
  static const success = Color(0xFF69C995);
  static const error = Color(0xFFF27777);
}

const _cardRadius = BorderRadius.all(Radius.circular(16));
const _buttonRadius = BorderRadius.all(Radius.circular(28));
const _sheetRadius = BorderRadius.vertical(top: Radius.circular(24));

/// Material 3 dark theme built from the spec tokens. No gradients.
ThemeData peachTheme() {
  const scheme = ColorScheme.dark(
    primary: PeachColors.peachOrange,
    onPrimary: Color(0xFF1A100C),
    secondary: PeachColors.softPeach,
    onSecondary: Color(0xFF1A100C),
    tertiary: PeachColors.deepPeach,
    onTertiary: Color(0xFF1A100C),
    surface: PeachColors.elevatedSurface,
    onSurface: PeachColors.primaryText,
    error: PeachColors.error,
    onError: PeachColors.primaryText,
    outline: PeachColors.mutedText,
  );

  final base = ThemeData(
    useMaterial3: true,
    brightness: Brightness.dark,
    colorScheme: scheme,
    scaffoldBackgroundColor: PeachColors.background,
    fontFamily: 'Manrope',
  );

  return base.copyWith(
    textTheme: base.textTheme.apply(
      bodyColor: PeachColors.primaryText,
      displayColor: PeachColors.primaryText,
    ),
    iconTheme: const IconThemeData(color: PeachColors.primaryText),
    appBarTheme: const AppBarTheme(
      backgroundColor: PeachColors.background,
      foregroundColor: PeachColors.primaryText,
      elevation: 0,
      centerTitle: false,
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: PeachColors.peachOrange,
        foregroundColor: const Color(0xFF1A100C),
        minimumSize: const Size(48, 48),
        shape: const RoundedRectangleBorder(borderRadius: _buttonRadius),
        textStyle: const TextStyle(fontWeight: FontWeight.w600),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: PeachColors.primaryText,
        side: const BorderSide(color: PeachColors.elevatedSurface),
        minimumSize: const Size(48, 48),
        shape: const RoundedRectangleBorder(borderRadius: _buttonRadius),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: PeachColors.peachOrange,
        foregroundColor: const Color(0xFF1A100C),
        shape: const RoundedRectangleBorder(borderRadius: _buttonRadius),
      ),
    ),
    inputDecorationTheme: const InputDecorationTheme(
      filled: true,
      fillColor: PeachColors.secondaryBackground,
      border: OutlineInputBorder(
        borderRadius: _cardRadius,
        borderSide: BorderSide.none,
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: _cardRadius,
        borderSide: BorderSide(color: PeachColors.peachOrange),
      ),
      labelStyle: TextStyle(color: PeachColors.secondaryText),
      hintStyle: TextStyle(color: PeachColors.mutedText),
    ),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: PeachColors.secondaryBackground,
      modalBackgroundColor: PeachColors.secondaryBackground,
      shape: RoundedRectangleBorder(borderRadius: _sheetRadius),
      showDragHandle: true,
    ),
    dialogTheme: const DialogThemeData(
      backgroundColor: PeachColors.secondaryBackground,
      shape: RoundedRectangleBorder(borderRadius: _cardRadius),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: PeachColors.secondaryBackground,
      indicatorColor: PeachColors.peachOrange.withAlpha(46),
      labelTextStyle: WidgetStateProperty.resolveWith((states) {
        final selected = states.contains(WidgetState.selected);
        return TextStyle(
          fontSize: 12,
          fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
          color: selected ? PeachColors.peachOrange : PeachColors.secondaryText,
        );
      }),
      iconTheme: WidgetStateProperty.resolveWith((states) {
        return IconThemeData(
          color: states.contains(WidgetState.selected)
              ? PeachColors.peachOrange
              : PeachColors.secondaryText,
        );
      }),
    ),
    snackBarTheme: const SnackBarThemeData(
      backgroundColor: PeachColors.elevatedSurface,
      contentTextStyle: TextStyle(color: PeachColors.primaryText),
      behavior: SnackBarBehavior.floating,
    ),
    dividerTheme: const DividerThemeData(color: PeachColors.elevatedSurface, thickness: 1),
  );
}
