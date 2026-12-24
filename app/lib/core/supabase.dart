import 'package:supabase_flutter/supabase_flutter.dart';

import 'config.dart';

/// Initialises Supabase from the build-time values. Safe to call once.
Future<void> initSupabase() async {
  if (!AppConfig.isConfigured) return;
  await Supabase.initialize(
    url: AppConfig.supabaseUrl,
    anonKey: AppConfig.supabaseAnonKey,
  );
}

SupabaseClient supabaseClient() => Supabase.instance.client;
