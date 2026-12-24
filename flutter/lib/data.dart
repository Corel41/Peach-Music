import 'package:flutter/material.dart';

class Track {
  final String id;
  final String title;
  final String artist;
  final String album;
  final int duration; // seconds
  final int seed; // drives the generated cover gradient
  const Track({
    required this.id,
    required this.title,
    required this.artist,
    required this.album,
    required this.duration,
    required this.seed,
  });
}

// Mock catalogue — in production this is served from the Supabase central
// catalogue (songs, albums, audio_assets), artwork from Cloudflare R2.
const List<Track> tracks = [
  Track(id: 't1', title: 'Sunset Boulevard', artist: 'Lavi Mwangi', album: 'Coastal', duration: 213, seed: 11),
  Track(id: 't2', title: 'Nairobi Nights', artist: 'Sauti Soul', album: 'City Lights', duration: 198, seed: 27),
  Track(id: 't3', title: 'Mango Skies', artist: 'Amani', album: 'Tropical', duration: 241, seed: 5),
  Track(id: 't4', title: 'River Stone', artist: 'The Baobabs', album: 'Savanna', duration: 187, seed: 42),
  Track(id: 't5', title: 'Lantern', artist: 'Zara K', album: 'Glow', duration: 226, seed: 19),
  Track(id: 't6', title: 'Highland Drift', artist: 'Kiliman', album: 'Peaks', duration: 204, seed: 33),
  Track(id: 't7', title: 'Paper Planes', artist: 'Jah P', album: 'Echoes', duration: 219, seed: 8),
  Track(id: 't8', title: 'Velvet Morning', artist: 'Nuru', album: 'Soft', duration: 233, seed: 51),
  Track(id: 't9', title: 'Copper Sun', artist: 'Lavi Mwangi', album: 'Coastal', duration: 195, seed: 23),
  Track(id: 't10', title: 'Slow Tide', artist: 'Amani', album: 'Tropical', duration: 248, seed: 14),
  Track(id: 't11', title: 'Neon Market', artist: 'Sauti Soul', album: 'City Lights', duration: 176, seed: 38),
  Track(id: 't12', title: 'Gold Leaf', artist: 'Zara K', album: 'Glow', duration: 212, seed: 6),
];

Track getTrack(String id) =>
    tracks.firstWhere((t) => t.id == id, orElse: () => tracks.first);

class Collection {
  final String id;
  final String title;
  final String subtitle;
  final int seed;
  final List<Color> accent;
  const Collection(this.id, this.title, this.subtitle, this.seed, this.accent);
}

const List<Collection> collections = [
  Collection('c1', 'Peach Flow', 'Your daily mix', 12, [Color(0xFFFF9B79), Color(0xFFF47759)]),
  Collection('c2', 'Discover Weekly', 'New for you', 30, [Color(0xFFA4A4AE), Color(0xFF70707B)]),
  Collection('c3', 'Kenyan Hits', 'Trending locally', 21, [Color(0xFF69C995), Color(0xFF24242C)]),
  Collection('c4', 'Chill Evening', 'Made for you', 7, [Color(0xFFFFC3A9), Color(0xFFF47759)]),
];

const List<String> recent = ['t1', 't5', 't9', 't3', 't11', 't7'];
const List<String> madeForYou = ['t2', 't8', 't6', 't10', 't4', 't12'];

const List<String> genres = ['Afrobeat', 'Bongo', 'Gospel', 'Genge', 'Rhumba', 'Taarab', 'Benga', 'House'];
const List<String> trendingSearches = ['Sauti Soul', 'New Afrobeat', 'Lavi Mwangi', 'Chill lo-fi', 'Kenyan gospel'];
const List<String> searchHistory = ['Nairobi Nights', 'Mango Skies', 'Zara K', 'Peak playlist'];

String fmt(int sec) {
  final m = sec ~/ 60;
  final s = sec % 60;
  return '$m:${s.toString().padLeft(2, '0')}';
}

LinearGradient coverGradient(int seed) {
  final h1 = (seed * 47) % 360;
  final h2 = (h1 + 40) % 360;
  return LinearGradient(
    colors: [
      HSLColor.fromAHSL(1, h1.toDouble(), 0.7, 0.62).toColor(),
      HSLColor.fromAHSL(1, h2.toDouble(), 0.65, 0.48).toColor(),
    ],
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
  );
}

String greeting() {
  final h = DateTime.now().hour;
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}
