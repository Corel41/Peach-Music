/// Playback and download preferences stored in public.user_preferences.
class UserPreferences {
  const UserPreferences({
    this.preferredQuality = 'standard',
    this.crossfadeMs = 0,
    this.autoplay = true,
    this.downloadsWifiOnly = true,
    this.theme = 'system',
  });

  static const qualities = ['data_saver', 'standard', 'high', 'original'];
  static const themes = ['system', 'dark', 'light'];

  final String preferredQuality;
  final int crossfadeMs;
  final bool autoplay;
  final bool downloadsWifiOnly;
  final String theme;

  factory UserPreferences.fromRow(Map<String, dynamic> row) {
    return UserPreferences(
      preferredQuality: (row['preferred_quality'] as String?) ?? 'standard',
      crossfadeMs: (row['crossfade_ms'] as num?)?.toInt() ?? 0,
      autoplay: (row['autoplay'] as bool?) ?? true,
      downloadsWifiOnly: (row['downloads_wifi_only'] as bool?) ?? true,
      theme: (row['theme'] as String?) ?? 'system',
    );
  }

  Map<String, dynamic> toRow() => {
        'preferred_quality': preferredQuality,
        'crossfade_ms': crossfadeMs.clamp(0, 12000),
        'autoplay': autoplay,
        'downloads_wifi_only': downloadsWifiOnly,
        'theme': theme,
      };

  UserPreferences copyWith({
    String? preferredQuality,
    int? crossfadeMs,
    bool? autoplay,
    bool? downloadsWifiOnly,
    String? theme,
  }) {
    return UserPreferences(
      preferredQuality: preferredQuality ?? this.preferredQuality,
      crossfadeMs: crossfadeMs ?? this.crossfadeMs,
      autoplay: autoplay ?? this.autoplay,
      downloadsWifiOnly: downloadsWifiOnly ?? this.downloadsWifiOnly,
      theme: theme ?? this.theme,
    );
  }
}
