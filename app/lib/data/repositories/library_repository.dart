import 'dart:async';
import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../models/song.dart';

enum FavoriteType { song, album, artist }

class PlaylistSummary {
  const PlaylistSummary({
    required this.id,
    required this.name,
    this.description,
    this.songCount = 0,
    this.ownerId,
  });

  final String id;
  final String name;
  final String? description;
  final int songCount;
  final String? ownerId;
}

class PlaylistWithSongs {
  const PlaylistWithSongs({required this.playlist, required this.songs});

  final PlaylistSummary playlist;
  final List<Song> songs;
}

class HistoryEntry {
  const HistoryEntry({required this.song, required this.playedAt, this.completed = false});

  final Song song;
  final DateTime playedAt;
  final bool completed;
}

class HistoryDay {
  const HistoryDay({required this.label, required this.day, required this.entries});

  final String label;
  final DateTime day;
  final List<HistoryEntry> entries;
}

/// Groups history entries by local calendar day, newest day first.
/// Headers are "Today", "Yesterday" or d/m/yyyy.
List<HistoryDay> groupHistoryByDay(List<HistoryEntry> entries, {DateTime? now}) {
  final localNow = (now ?? DateTime.now()).toLocal();
  final today = DateTime(localNow.year, localNow.month, localNow.day);
  final buckets = <DateTime, List<HistoryEntry>>{};
  for (final entry in entries) {
    final local = entry.playedAt.toLocal();
    final day = DateTime(local.year, local.month, local.day);
    buckets.putIfAbsent(day, () => []).add(entry);
  }
  final days = buckets.keys.toList()..sort((a, b) => b.compareTo(a));
  return [
    for (final day in days)
      HistoryDay(
        label: _dayLabel(day, today),
        day: day,
        entries: buckets[day]!..sort((a, b) => b.playedAt.compareTo(a.playedAt)),
      ),
  ];
}

String _dayLabel(DateTime day, DateTime today) {
  final diff = today.difference(day).inDays;
  if (diff == 0) return 'Today';
  if (diff == 1) return 'Yesterday';
  return '${day.day}/${day.month}/${day.year}';
}

/// Thin data-access layer over Supabase so repository tests can run against an
/// in-memory implementation.
abstract class LibraryApi {
  Future<String?> currentUserId();

  Future<void> addFavorite(String itemType, String itemId);

  Future<void> removeFavorite(String itemType, String itemId);

  Future<List<Map<String, dynamic>>> listFavoriteRows(String itemType);

  Future<Map<String, dynamic>> insertPlaylist(Map<String, dynamic> row);

  Future<void> updatePlaylist(String id, Map<String, dynamic> patch);

  Future<void> deletePlaylistRow(String id);

  Future<Map<String, dynamic>?> playlistRow(String id);

  Future<List<Map<String, dynamic>>> listPlaylistRows();

  Future<List<Map<String, dynamic>>> listPlaylistSongRows(String playlistId);

  Future<void> insertPlaylistSong(Map<String, dynamic> row);

  Future<void> deletePlaylistSong(String playlistId, String songId);

  Future<void> updatePlaylistSongPosition(String playlistId, String songId, int position);

  Future<List<Map<String, dynamic>>> listHistoryRows({int limit = 100});

  Stream<List<Map<String, dynamic>>> watchHistoryRows();

  Future<void> callRecordListening(String songId, int msPlayed, bool completed);

  Future<List<Map<String, dynamic>>> songsByIds(List<String> ids);

  Future<List<String>> followedArtistIds();
}

class SupabaseLibraryApi implements LibraryApi {
  SupabaseLibraryApi(this._client);

  final SupabaseClient _client;

  static const _songColumns =
      'id, title, duration_ms, artwork_key, recording_key, is_published, primary_artist_id, album_id, artists(name)';

  String get _userId {
    final userId = _client.auth.currentUser?.id;
    if (userId == null) throw StateError('Not signed in');
    return userId;
  }

  @override
  Future<String?> currentUserId() async => _client.auth.currentUser?.id;

  @override
  Future<void> addFavorite(String itemType, String itemId) async {
    await _client.from('favorites').insert({
      'user_id': _userId,
      'item_type': itemType,
      'item_id': itemId,
    });
  }

  @override
  Future<void> removeFavorite(String itemType, String itemId) async {
    await _client
        .from('favorites')
        .delete()
        .eq('user_id', _userId)
        .eq('item_type', itemType)
        .eq('item_id', itemId);
  }

  @override
  Future<List<Map<String, dynamic>>> listFavoriteRows(String itemType) async {
    final rows = await _client
        .from('favorites')
        .select('item_id')
        .eq('item_type', itemType)
        .order('created_at', ascending: false);
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  @override
  Future<Map<String, dynamic>> insertPlaylist(Map<String, dynamic> row) async {
    final data = await _client
        .from('playlists')
        .insert(row)
        .select('id, name, description, owner_id')
        .single();
    return Map<String, dynamic>.from(data);
  }

  @override
  Future<void> updatePlaylist(String id, Map<String, dynamic> patch) async {
    await _client.from('playlists').update(patch).eq('id', id);
  }

  @override
  Future<void> deletePlaylistRow(String id) async {
    // playlist_songs rows go with the playlist through ON DELETE CASCADE.
    await _client.from('playlists').delete().eq('id', id);
  }

  @override
  Future<Map<String, dynamic>?> playlistRow(String id) async {
    final row = await _client
        .from('playlists')
        .select('id, name, description, owner_id, playlist_songs(count)')
        .eq('id', id)
        .maybeSingle();
    return row == null ? null : Map<String, dynamic>.from(row);
  }

  @override
  Future<List<Map<String, dynamic>>> listPlaylistRows() async {
    final rows = await _client
        .from('playlists')
        .select('id, name, description, owner_id, playlist_songs(count)')
        .order('created_at', ascending: false);
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  @override
  Future<List<Map<String, dynamic>>> listPlaylistSongRows(String playlistId) async {
    final rows = await _client
        .from('playlist_songs')
        .select('song_id, position')
        .eq('playlist_id', playlistId)
        .order('position', ascending: true);
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  @override
  Future<void> insertPlaylistSong(Map<String, dynamic> row) async {
    await _client.from('playlist_songs').insert(row);
  }

  @override
  Future<void> deletePlaylistSong(String playlistId, String songId) async {
    await _client.from('playlist_songs').delete().eq('playlist_id', playlistId).eq('song_id', songId);
  }

  @override
  Future<void> updatePlaylistSongPosition(String playlistId, String songId, int position) async {
    await _client
        .from('playlist_songs')
        .update({'position': position})
        .eq('playlist_id', playlistId)
        .eq('song_id', songId);
  }

  @override
  Future<List<Map<String, dynamic>>> listHistoryRows({int limit = 100}) async {
    final rows = await _client
        .from('listening_history')
        .select('id, song_id, played_at, completed')
        .order('played_at', ascending: false)
        .limit(limit);
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  @override
  Stream<List<Map<String, dynamic>>> watchHistoryRows() {
    return _client
        .from('listening_history')
        .stream(primaryKey: ['id'])
        .order('played_at', ascending: false)
        .limit(50)
        .map((rows) => rows.map((row) => Map<String, dynamic>.from(row)).toList());
  }

  @override
  Future<void> callRecordListening(String songId, int msPlayed, bool completed) async {
    await _client.rpc('record_listening', params: {
      'p_song_id': songId,
      'p_ms_played': msPlayed,
      'p_completed': completed,
    });
  }

  @override
  Future<List<Map<String, dynamic>>> songsByIds(List<String> ids) async {
    if (ids.isEmpty) return const [];
    final rows = await _client.from('songs').select(_songColumns).inFilter('id', ids);
    return rows.map((row) => Map<String, dynamic>.from(row)).toList();
  }

  @override
  Future<List<String>> followedArtistIds() async {
    final rows = await _client.from('followed_artists').select('artist_id').eq('user_id', _userId);
    return rows.map((row) => row['artist_id'] as String).toList();
  }
}

final libraryRepositoryProvider = Provider<LibraryRepository>(
  (ref) => LibraryRepository(SupabaseLibraryApi(Supabase.instance.client)),
);

/// Favourites, playlists and listening history for the signed-in user.
class LibraryRepository {
  LibraryRepository(this._api);

  final LibraryApi _api;

  Future<String?> currentUserId() => _api.currentUserId();

  Future<bool> isFavorite(FavoriteType type, String itemId) async {
    final rows = await _api.listFavoriteRows(type.name);
    return rows.any((row) => row['item_id'] == itemId);
  }

  /// Adds the favourite when missing and removes it when present.
  /// Returns true when the item is now a favourite.
  Future<bool> toggleFavorite(FavoriteType type, String itemId) async {
    if (await isFavorite(type, itemId)) {
      await _api.removeFavorite(type.name, itemId);
      return false;
    }
    await _api.addFavorite(type.name, itemId);
    return true;
  }

  Future<List<Song>> listFavorites(FavoriteType type) async {
    final rows = await _api.listFavoriteRows(type.name);
    final ids = rows.map((row) => row['item_id'] as String).toList();
    if (type != FavoriteType.song || ids.isEmpty) return const [];
    final songs = await _songsOrdered(ids);
    return songs;
  }

  Future<String> createPlaylist(String name, {String? description}) async {
    final trimmed = name.trim();
    if (trimmed.isEmpty) throw ArgumentError('Playlist name is required');
    final userId = await _api.currentUserId();
    if (userId == null) throw StateError('Not signed in');
    final row = await _api.insertPlaylist({
      'owner_id': userId,
      'name': trimmed,
      if (description != null && description.trim().isNotEmpty) 'description': description.trim(),
    });
    return row['id'] as String;
  }

  Future<void> renamePlaylist(String id, String name) async {
    final trimmed = name.trim();
    if (trimmed.isEmpty) throw ArgumentError('Playlist name is required');
    await _api.updatePlaylist(id, {'name': trimmed});
  }

  Future<void> deletePlaylist(String id) => _api.deletePlaylistRow(id);

  /// Copies the playlist and its songs, in order, into a new playlist owned by
  /// the same user.
  Future<String> duplicatePlaylist(String id) async {
    final source = await getPlaylistWithSongs(id);
    final newId = await createPlaylist(
      'Copy of ${source.playlist.name}',
      description: source.playlist.description,
    );
    for (final song in source.songs) {
      await addSongToPlaylist(newId, song.id);
    }
    return newId;
  }

  Future<void> addSongToPlaylist(String playlistId, String songId) async {
    final rows = await _api.listPlaylistSongRows(playlistId);
    if (rows.any((row) => row['song_id'] == songId)) return;
    final maxPosition = rows.isEmpty
        ? -1
        : rows.map((row) => (row['position'] as num?)?.toInt() ?? 0).reduce(math.max);
    await _api.insertPlaylistSong({
      'playlist_id': playlistId,
      'song_id': songId,
      'position': maxPosition + 1,
    });
  }

  Future<void> removeSongFromPlaylist(String playlistId, String songId) async {
    await _api.deletePlaylistSong(playlistId, songId);
    final rows = await _api.listPlaylistSongRows(playlistId);
    await reorderPlaylist(playlistId, rows.map((row) => row['song_id'] as String).toList());
  }

  /// Writes sequential positions 0..n-1 for the given song order.
  Future<void> reorderPlaylist(String playlistId, List<String> songIds) async {
    for (var position = 0; position < songIds.length; position++) {
      await _api.updatePlaylistSongPosition(playlistId, songIds[position], position);
    }
  }

  Future<List<PlaylistSummary>> listPlaylists() async {
    final rows = await _api.listPlaylistRows();
    return rows.map((row) => _summaryFromRow(row)).toList();
  }

  Future<PlaylistWithSongs> getPlaylistWithSongs(String id) async {
    final row = await _api.playlistRow(id);
    if (row == null) throw StateError('Playlist not found');
    final songRows = await _api.listPlaylistSongRows(id);
    final ids = songRows.map((r) => r['song_id'] as String).toList();
    final songs = await _songsOrdered(ids);
    return PlaylistWithSongs(playlist: _summaryFromRow(row, songCount: songs.length), songs: songs);
  }

  Future<List<HistoryEntry>> listHistory({int limit = 100}) async {
    final rows = await _api.listHistoryRows(limit: limit);
    return _entriesFromRows(rows);
  }

  Stream<List<HistoryEntry>> watchHistory() {
    return _api.watchHistoryRows().asyncMap(_entriesFromRows);
  }

  Future<void> recordPlayback(String songId, int msPlayed, bool completed) {
    return _api.callRecordListening(songId, msPlayed, completed);
  }

  Future<List<String>> followedArtistIds() => _api.followedArtistIds();

  Future<List<Song>> _songsOrdered(List<String> ids) async {
    if (ids.isEmpty) return const [];
    final rows = await _api.songsByIds(ids);
    final byId = {for (final row in rows) row['id'] as String: Song.fromRow(row)};
    return [
      for (final id in ids)
        if (byId.containsKey(id)) byId[id]!,
    ];
  }

  Future<List<HistoryEntry>> _entriesFromRows(List<Map<String, dynamic>> rows) async {
    if (rows.isEmpty) return const [];
    final ids = rows.map((row) => row['song_id'] as String).toSet().toList();
    final songs = await _songsOrdered(ids);
    final byId = {for (final song in songs) song.id: song};
    final entries = <HistoryEntry>[];
    for (final row in rows) {
      final song = byId[row['song_id']];
      if (song == null) continue;
      final playedAt = DateTime.tryParse(row['played_at']?.toString() ?? '')?.toLocal() ?? DateTime.now();
      entries.add(HistoryEntry(song: song, playedAt: playedAt, completed: row['completed'] == true));
    }
    return entries;
  }

  PlaylistSummary _summaryFromRow(Map<String, dynamic> row, {int? songCount}) {
    var count = songCount ?? 0;
    final nested = row['playlist_songs'];
    if (songCount == null && nested is List && nested.isNotEmpty) {
      final first = nested.first;
      if (first is Map && first['count'] is num) count = (first['count'] as num).toInt();
    }
    return PlaylistSummary(
      id: row['id'] as String,
      name: (row['name'] as String?) ?? 'Playlist',
      description: row['description'] as String?,
      songCount: count,
      ownerId: row['owner_id'] as String?,
    );
  }
}
