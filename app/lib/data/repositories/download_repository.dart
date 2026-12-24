import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../models/download.dart';

/// Data access for public.downloads, abstracted so tests can run in memory.
abstract class DownloadApi {
  Future<String?> currentUserId();

  Future<Map<String, dynamic>> upsertDownload(Map<String, dynamic> row);

  Future<Map<String, dynamic>> updateDownload(String id, Map<String, dynamic> patch);

  Future<Map<String, dynamic>?> rowForSong(String userId, String songId);

  Future<Map<String, dynamic>?> rowById(String id);

  Future<List<Map<String, dynamic>>> rowsForUser(String userId);

  Future<void> deleteRow(String id);
}

class SupabaseDownloadApi implements DownloadApi {
  SupabaseDownloadApi(this._client);

  final SupabaseClient _client;

  static const _columns =
      'id, user_id, song_id, audio_asset_id, status, local_path, size_bytes, quality, '
      'songs(id, title, duration_ms, artwork_key, recording_key, is_published, primary_artist_id, album_id, artists(name))';

  @override
  Future<String?> currentUserId() async => _client.auth.currentUser?.id;

  @override
  Future<Map<String, dynamic>> upsertDownload(Map<String, dynamic> row) async {
    final data = await _client
        .from('downloads')
        .upsert(row, onConflict: 'user_id,song_id')
        .select(_columns)
        .single();
    return Map<String, dynamic>.from(data);
  }

  @override
  Future<Map<String, dynamic>> updateDownload(String id, Map<String, dynamic> patch) async {
    final data = await _client
        .from('downloads')
        .update({...patch, 'updated_at': DateTime.now().toUtc().toIso8601String()})
        .eq('id', id)
        .select(_columns)
        .single();
    return Map<String, dynamic>.from(data);
  }

  @override
  Future<Map<String, dynamic>?> rowForSong(String userId, String songId) async {
    final row = await _client
        .from('downloads')
        .select(_columns)
        .eq('user_id', userId)
        .eq('song_id', songId)
        .maybeSingle();
    return row == null ? null : Map<String, dynamic>.from(row);
  }

  @override
  Future<Map<String, dynamic>?> rowById(String id) async {
    final row = await _client.from('downloads').select(_columns).eq('id', id).maybeSingle();
    return row == null ? null : Map<String, dynamic>.from(row);
  }

  @override
  Future<List<Map<String, dynamic>>> rowsForUser(String userId) async {
    final rows = await _client
        .from('downloads')
        .select(_columns)
        .eq('user_id', userId)
        .neq('status', 'removed')
        .order('created_at', ascending: false);
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  @override
  Future<void> deleteRow(String id) async {
    await _client.from('downloads').delete().eq('id', id);
  }
}

final downloadRepositoryProvider = Provider<DownloadRepository>(
  (ref) => DownloadRepository(SupabaseDownloadApi(Supabase.instance.client)),
);

/// Downloads table access for the signed-in user. RLS keeps rows owner-only.
class DownloadRepository {
  DownloadRepository(this._api);

  final DownloadApi _api;

  Future<String?> currentUserId() => _api.currentUserId();

  Future<Download> upsert({
    required String userId,
    required String songId,
    String? quality,
    DownloadStatus status = DownloadStatus.pending,
    bool resetLocalFile = false,
  }) async {
    final row = await _api.upsertDownload({
      'user_id': userId,
      'song_id': songId,
      'status': status.name,
      'quality': quality,
      if (resetLocalFile) 'local_path': null,
      if (resetLocalFile) 'size_bytes': null,
    });
    return Download.fromRow(row);
  }

  Future<Download> update(
    String id, {
    DownloadStatus? status,
    String? localPath,
    int? sizeBytes,
    String? quality,
  }) async {
    final patch = <String, dynamic>{
      if (status != null) 'status': status.name,
      if (localPath != null) 'local_path': localPath,
      if (sizeBytes != null) 'size_bytes': sizeBytes,
      if (quality != null) 'quality': quality,
    };
    final row = await _api.updateDownload(id, patch);
    return Download.fromRow(row);
  }

  Future<Download?> getById(String id) async {
    final row = await _api.rowById(id);
    return row == null ? null : Download.fromRow(row);
  }

  Future<Download?> findForSong(String songId) async {
    final userId = await _api.currentUserId();
    if (userId == null) return null;
    final row = await _api.rowForSong(userId, songId);
    return row == null ? null : Download.fromRow(row);
  }

  /// Completed download with a local file for this song, or null.
  Future<Download?> findCompletedForSong(String songId) async {
    final download = await findForSong(songId);
    if (download == null || !download.isCompleted || download.status == DownloadStatus.removed) {
      return null;
    }
    return download;
  }

  Future<List<Download>> listForUser(String userId) async {
    final rows = await _api.rowsForUser(userId);
    return rows.map(Download.fromRow).toList();
  }

  Future<void> deleteRow(String id) => _api.deleteRow(id);
}
