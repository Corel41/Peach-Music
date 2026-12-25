import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../models/song.dart';

final statsRepositoryProvider = Provider<StatsRepository>(
  (ref) => StatsRepository(Supabase.instance.client),
);

class TopSongStat {
  const TopSongStat({required this.song, required this.plays, required this.msPlayed});

  final Song song;
  final int plays;
  final int msPlayed;
}

class TopArtistStat {
  const TopArtistStat({
    required this.artistId,
    required this.artistName,
    required this.plays,
    required this.msPlayed,
  });

  final String artistId;
  final String artistName;
  final int plays;
  final int msPlayed;
}

class DayStat {
  const DayStat({required this.day, required this.plays, required this.msPlayed});

  final String day;
  final int plays;
  final int msPlayed;
}

/// Real listening numbers from listening_stats. Empty when the user has no
/// listening history in the window.
class ListeningStats {
  const ListeningStats({
    this.windowDays = 30,
    this.totalMs = 0,
    this.totalPlays = 0,
    this.completedPlays = 0,
    this.differentSongs = 0,
    this.topSongs = const [],
    this.topArtists = const [],
    this.days = const [],
  });

  final int windowDays;
  final int totalMs;
  final int totalPlays;
  final int completedPlays;
  final int differentSongs;
  final List<TopSongStat> topSongs;
  final List<TopArtistStat> topArtists;
  final List<DayStat> days;

  bool get isEmpty => totalPlays == 0;

  factory ListeningStats.fromJson(Map<String, dynamic> json) {
    int asInt(Object? value) => value is num ? value.toInt() : int.tryParse('$value') ?? 0;
    final rawSongs = json['top_songs'];
    final rawArtists = json['top_artists'];
    final rawDays = json['days'];
    return ListeningStats(
      windowDays: asInt(json['window_days']),
      totalMs: asInt(json['total_ms']),
      totalPlays: asInt(json['total_plays']),
      completedPlays: asInt(json['completed_plays']),
      differentSongs: asInt(json['different_songs']),
      topSongs: rawSongs is List
          ? rawSongs.whereType<Map>().map((row) {
              final map = Map<String, dynamic>.from(row);
              return TopSongStat(
                song: Song(
                  id: (map['song_id'] ?? '').toString(),
                  title: (map['title'] ?? 'Untitled').toString(),
                  artistName: (map['artist_name'] ?? 'Unknown Artist').toString(),
                  artworkKey: map['artwork_key']?.toString(),
                  isPublished: true,
                  assetReady: true,
                ),
                plays: asInt(map['plays']),
                msPlayed: asInt(map['ms_played']),
              );
            }).toList()
          : const [],
      topArtists: rawArtists is List
          ? rawArtists.whereType<Map>().map((row) {
              final map = Map<String, dynamic>.from(row);
              return TopArtistStat(
                artistId: (map['artist_id'] ?? '').toString(),
                artistName: (map['artist_name'] ?? 'Unknown Artist').toString(),
                plays: asInt(map['plays']),
                msPlayed: asInt(map['ms_played']),
              );
            }).toList()
          : const [],
      days: rawDays is List
          ? rawDays.whereType<Map>().map((row) {
              final map = Map<String, dynamic>.from(row);
              return DayStat(
                day: (map['day'] ?? '').toString(),
                plays: asInt(map['plays']),
                msPlayed: asInt(map['ms_played']),
              );
            }).toList()
          : const [],
    );
  }
}

/// Reads the signed-in user's listening stats through the listening_stats RPC.
class StatsRepository {
  StatsRepository(this._client);

  final SupabaseClient _client;

  Future<ListeningStats> load({int days = 30}) async {
    final result = await _client.rpc('listening_stats', params: {'p_days': days});
    if (result is Map) return ListeningStats.fromJson(Map<String, dynamic>.from(result));
    return ListeningStats(windowDays: days);
  }
}

/// "2 h 15 min", "45 min" or "<1 min".
String formatListeningTime(int ms) {
  if (ms <= 0) return '0 min';
  final totalMinutes = ms ~/ 60000;
  if (totalMinutes < 1) return '<1 min';
  final hours = totalMinutes ~/ 60;
  final minutes = totalMinutes % 60;
  if (hours == 0) return '$minutes min';
  if (minutes == 0) return '$hours h';
  return '$hours h $minutes min';
}
