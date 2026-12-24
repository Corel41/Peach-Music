/// Build-time configuration. Values arrive through --dart-define only.
class AppConfig {
  static const supabaseUrl = String.fromEnvironment('SUPABASE_URL');
  static const supabaseAnonKey = String.fromEnvironment('SUPABASE_ANON_KEY');

  /// Set to the enabled provider slug (for example "audius") when the
  /// deployment has discovery enabled. Empty means catalogue-only search.
  static const acquisitionProvider = String.fromEnvironment('ACQUISITION_PROVIDER');

  static bool get isConfigured => supabaseUrl.isNotEmpty && supabaseAnonKey.isNotEmpty;
  static bool get hasAcquisitionProvider => acquisitionProvider.trim().isNotEmpty;
}
