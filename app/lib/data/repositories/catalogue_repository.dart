import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../models/song.dart';

/// Calls a Postgres function by name with named parameters.
typedef RpcInvoker = Future<dynamic> Function(String functionName, Map<String, dynamic> params);

final catalogueRepositoryProvider = Provider<CatalogueRepository>(
  (ref) => CatalogueRepository(Supabase.instance.client),
);

/// Read access to the shared, published catalogue.
class CatalogueRepository {
  CatalogueRepository(this._client, {RpcInvoker? rpc})
      : _rpc = rpc ?? ((fn, params) => _client.rpc(fn, params: params));

  final SupabaseClient _client;
  final RpcInvoker _rpc;

  static const _songColumns =
      'id, title, duration_ms, artwork_key, recording_key, is_published, primary_artist_id, album_id, artists(name)';

  /// Full-text and fuzzy search over published songs with ready audio.
  Future<List<Song>> search(String query, {int limit = 20, int offset = 0}) async {
    final trimmed = query.trim();
    if (trimmed.isEmpty) return const [];
    final rows = await _rpc('search_catalogue', {
      'p_query': trimmed,
      'p_limit': limit,
      'p_offset': offset,
    });
    if (rows is! List) return const [];
    return rows
        .whereType<Map>()
        .map((row) => Song.fromRow(Map<String, dynamic>.from(row)))
        .toList();
  }

  /// Published songs, newest first.
  Future<List<Song>> recentCatalogue({int limit = 20}) async {
    final rows = await _client
        .from('songs')
        .select(_songColumns)
        .eq('is_published', true)
        .order('created_at', ascending: false)
        .limit(limit);
    return rows.map(Song.fromRow).toList();
  }

  Future<Song?> getSong(String id) async {
    final row = await _client.from('songs').select(_songColumns).eq('id', id).maybeSingle();
    return row == null ? null : Song.fromRow(row);
  }

  /// Published songs by one artist, newest first.
  Future<List<Song>> songsByArtist(String artistId, {int limit = 10}) async {
    final rows = await _client
        .from('songs')
        .select(_songColumns)
        .eq('primary_artist_id', artistId)
        .eq('is_published', true)
        .order('created_at', ascending: false)
        .limit(limit);
    return rows.map(Song.fromRow).toList();
  }
}
