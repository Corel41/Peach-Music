import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../models/user_preferences.dart';

final profileRepositoryProvider = Provider<ProfileRepository>(
  (ref) => ProfileRepository(Supabase.instance.client),
);

/// Reads and updates the signed-in user's profile and preferences.
/// RLS on profiles and user_preferences limits every call to the owner.
class ProfileRepository {
  ProfileRepository(this._client);

  final SupabaseClient _client;

  Future<Map<String, dynamic>?> getProfile(String userId) async {
    final row = await _client
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .eq('id', userId)
        .maybeSingle();
    return row;
  }

  Future<void> updateProfile(
    String userId, {
    String? displayName,
    String? username,
    String? avatarUrl,
  }) async {
    final patch = <String, dynamic>{};
    if (displayName != null) patch['display_name'] = displayName.trim();
    if (username != null) patch['username'] = username.trim().isEmpty ? null : username.trim();
    if (avatarUrl != null) patch['avatar_url'] = avatarUrl.trim().isEmpty ? null : avatarUrl.trim();
    if (patch.isEmpty) return;
    await _client.from('profiles').update(patch).eq('id', userId);
  }

  Future<UserPreferences> getPreferences(String userId) async {
    final row = await _client
        .from('user_preferences')
        .select('preferred_quality, crossfade_ms, autoplay, downloads_wifi_only, theme')
        .eq('user_id', userId)
        .maybeSingle();
    if (row == null) return const UserPreferences();
    return UserPreferences.fromRow(row);
  }

  Future<void> updatePreferences(String userId, UserPreferences preferences) async {
    await _client.from('user_preferences').upsert({
      'user_id': userId,
      ...preferences.toRow(),
      'updated_at': DateTime.now().toUtc().toIso8601String(),
    });
  }
}
