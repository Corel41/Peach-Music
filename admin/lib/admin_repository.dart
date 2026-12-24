import 'package:supabase_flutter/supabase_flutter.dart';

class MostStreamedSong {
  const MostStreamedSong({required this.songId, required this.title, required this.plays});

  final String songId;
  final String title;
  final int plays;
}

class DashboardData {
  const DashboardData({
    this.profiles = 0,
    this.songs = 0,
    this.artists = 0,
    this.albums = 0,
    this.audioAssets = 0,
    this.storageBytes = 0,
    this.jobsByStatus = const {},
    this.failedJobs = 0,
    this.mostStreamed = const [],
  });

  final int profiles;
  final int songs;
  final int artists;
  final int albums;
  final int audioAssets;
  final int storageBytes;
  final Map<String, int> jobsByStatus;
  final int failedJobs;
  final List<MostStreamedSong> mostStreamed;

  bool get hasStreamData => mostStreamed.isNotEmpty;

  String get storageLabel {
    if (storageBytes >= 1 << 30) return '${(storageBytes / (1 << 30)).toStringAsFixed(2)} GB';
    return '${(storageBytes / (1 << 20)).toStringAsFixed(1)} MB';
  }
}

class DuplicateGroup {
  const DuplicateGroup({required this.kind, required this.value, required this.songIds});

  final String kind;
  final String value;
  final List<String> songIds;
}

/// Admin data access. Uses the same Supabase project and the anon key with the
/// signed-in user's JWT. Every admin read is protected by the is_admin() RLS
/// policies; retryJob calls the admin-only retry_acquisition_job RPC.
class AdminRepository {
  AdminRepository(this._client);

  final SupabaseClient _client;

  String? get currentUserEmail => _client.auth.currentUser?.email;

  Future<void> signIn(String email, String password) async {
    await _client.auth.signInWithPassword(email: email.trim(), password: password);
  }

  Future<void> signOut() async {
    await _client.auth.signOut();
  }

  Future<bool> isAdmin() async {
    final userId = _client.auth.currentUser?.id;
    if (userId == null) return false;
    final rows = await _client.from('admin_roles').select('user_id').eq('user_id', userId);
    return rows.isNotEmpty;
  }

  // MVP-scale counts: reads id columns and counts in Dart. Swap for count
  // aggregates if the tables grow large.
  Future<int> _count(String table) async {
    final rows = await _client.from(table).select('id');
    return rows.length;
  }

  Future<DashboardData> dashboard() async {
    final profiles = await _count('profiles');
    final songs = await _count('songs');
    final artists = await _count('artists');
    final albums = await _count('albums');

    final assetRows = await _client.from('audio_assets').select('id, size_bytes, status');
    var storageBytes = 0;
    for (final row in assetRows) {
      if (row['status'] == 'ready') {
        storageBytes += (row['size_bytes'] as num?)?.toInt() ?? 0;
      }
    }

    final jobRows = await _client.from('acquisition_jobs').select('status');
    final jobsByStatus = <String, int>{};
    for (final row in jobRows) {
      final status = (row['status'] as String?) ?? 'pending';
      jobsByStatus[status] = (jobsByStatus[status] ?? 0) + 1;
    }

    final historyRows = await _client.from('listening_history').select('song_id');
    final mostStreamed = await _mostStreamed(historyRows);

    return DashboardData(
      profiles: profiles,
      songs: songs,
      artists: artists,
      albums: albums,
      audioAssets: assetRows.length,
      storageBytes: storageBytes,
      jobsByStatus: jobsByStatus,
      failedJobs: jobsByStatus['failed'] ?? 0,
      mostStreamed: mostStreamed,
    );
  }

  Future<List<MostStreamedSong>> _mostStreamed(List<Map<String, dynamic>> historyRows) async {
    if (historyRows.isEmpty) return const [];
    final counts = <String, int>{};
    for (final row in historyRows) {
      final songId = row['song_id'] as String?;
      if (songId == null) continue;
      counts[songId] = (counts[songId] ?? 0) + 1;
    }
    if (counts.isEmpty) return const [];
    final ordered = counts.entries.toList()..sort((a, b) => b.value.compareTo(a.value));
    final top = ordered.take(10).toList();
    final songRows = await _client
        .from('songs')
        .select('id, title')
        .inFilter('id', top.map((entry) => entry.key).toList());
    final titles = {
      for (final row in songRows) row['id'] as String: (row['title'] as String?) ?? 'Untitled',
    };
    return [
      for (final entry in top)
        MostStreamedSong(songId: entry.key, title: titles[entry.key] ?? 'Song', plays: entry.value),
    ];
  }

  Future<List<Map<String, dynamic>>> listJobs({String status = 'all', int page = 0, int pageSize = 25}) async {
    var query = _client.from('acquisition_jobs').select(
          'id, recording_key, status, provider_slug, retry_count, max_retries, error_code, error_detail, '
          'song_id, claimed_by, claimed_at, created_at, updated_at, metadata',
        );
    if (status != 'all') {
      query = query.eq('status', status);
    }
    final rows = await query
        .order('created_at', ascending: false)
        .range(page * pageSize, page * pageSize + pageSize - 1);
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  /// Live job rows for the Jobs screen auto-refresh.
  Stream<List<Map<String, dynamic>>> watchJobs() {
    return _client
        .from('acquisition_jobs')
        .stream(primaryKey: ['id'])
        .order('created_at', ascending: false)
        .limit(50)
        .map((rows) => rows.map((row) => Map<String, dynamic>.from(row)).toList());
  }

  Future<bool> retryJob(String jobId) async {
    final result = await _client.rpc('retry_acquisition_job', params: {'p_job_id': jobId});
    return result == true;
  }

  Future<List<Map<String, dynamic>>> songs({int page = 0, String query = '', int pageSize = 25}) async {
    var builder = _client.from('songs').select(
          'id, title, normalized_title, recording_key, is_published, duration_ms, artwork_key, created_at, '
          'artists(name), albums(title)',
        );
    final trimmed = query.trim();
    if (trimmed.isNotEmpty) {
      builder = builder.ilike('title', '%$trimmed%');
    }
    final rows = await builder
        .order('created_at', ascending: false)
        .range(page * pageSize, page * pageSize + pageSize - 1);
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  Future<List<Map<String, dynamic>>> songAssets(String songId) async {
    final rows = await _client
        .from('song_audio_links')
        .select(
          'audio_assets(id, format, codec, size_bytes, duration_ms, bitrate_kbps, sample_rate_hz, channels, '
          'checksum_sha256, storage_key, status, is_lossless, source_quality, created_at)',
        )
        .eq('song_id', songId);
    final assets = <Map<String, dynamic>>[];
    for (final row in rows) {
      final asset = row['audio_assets'];
      if (asset is Map) assets.add(Map<String, dynamic>.from(asset));
    }
    return assets;
  }

  /// Same checksum or same recording key across real rows.
  Future<List<DuplicateGroup>> duplicateCandidates() async {
    final groups = <DuplicateGroup>[];
    final assetRows = await _client.from('audio_assets').select('id, song_id, checksum_sha256');
    final byChecksum = <String, List<String>>{};
    for (final row in assetRows) {
      final checksum = row['checksum_sha256'] as String?;
      final songId = row['song_id'] as String?;
      if (checksum == null || songId == null) continue;
      byChecksum.putIfAbsent(checksum, () => []).add(songId);
    }
    for (final entry in byChecksum.entries) {
      final unique = entry.value.toSet().toList();
      if (unique.length > 1) {
        groups.add(DuplicateGroup(kind: 'checksum', value: entry.key, songIds: unique));
      }
    }
    final songRows = await _client.from('songs').select('id, recording_key');
    final byKey = <String, List<String>>{};
    for (final row in songRows) {
      final key = row['recording_key'] as String?;
      final id = row['id'] as String?;
      if (key == null || id == null) continue;
      byKey.putIfAbsent(key, () => []).add(id);
    }
    for (final entry in byKey.entries) {
      if (entry.value.length > 1) {
        groups.add(DuplicateGroup(kind: 'recording_key', value: entry.key, songIds: entry.value));
      }
    }
    return groups;
  }

  Future<List<Map<String, dynamic>>> users({int page = 0, int pageSize = 25}) async {
    final rows = await _client
        .from('profiles')
        .select('id, username, display_name, created_at')
        .order('created_at', ascending: false)
        .range(page * pageSize, page * pageSize + pageSize - 1);
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  Future<List<Map<String, dynamic>>> providers() async {
    final rows = await _client
        .from('acquisition_providers')
        .select('slug, display_name, is_enabled, config, updated_at')
        .order('slug');
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  Future<void> setProviderEnabled(String slug, bool enabled) async {
    await _client
        .from('acquisition_providers')
        .update({'is_enabled': enabled, 'updated_at': DateTime.now().toUtc().toIso8601String()})
        .eq('slug', slug);
  }
}
