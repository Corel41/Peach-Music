import 'package:flutter/material.dart';
import '../data.dart';
import '../player.dart';
import '../widgets/branding.dart';
import '../widgets/cards.dart';

class LibraryScreen extends StatelessWidget {
  final PlayerModel player;
  const LibraryScreen({super.key, required this.player});

  static const _favIds = ['t1', 't5', 't2', 't9'];
  static const _historyIds = ['t3', 't7', 't11', 't6', 't8'];

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.only(bottom: 16),
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 16, 18, 8),
          child: Row(
            children: [
              const PeachLogo(size: 26),
              const SizedBox(width: 8),
              const Text('Library', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
              const Spacer(),
              Container(
                width: 40, height: 40,
                decoration: const BoxDecoration(color: Color(0xFF24242C), shape: BoxShape.circle),
                child: const Icon(Icons.add, color: Colors.white),
              ),
            ],
          ),
        ),
        _sectionTitle('Favourites'),
        SizedBox(
          height: 188,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 18),
            itemCount: _favIds.length,
            separatorBuilder: (_, __) => const SizedBox(width: 14),
            itemBuilder: (_, i) => MediaCard(track: getTrack(_favIds[i]), player: player),
          ),
        ),
        _sectionTitle('Your playlists'),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 12,
            crossAxisSpacing: 12,
            childAspectRatio: 1.7,
            children: [
              for (final c in collections)
                Container(
                  decoration: BoxDecoration(gradient: LinearGradient(colors: c.accent), borderRadius: BorderRadius.circular(16)),
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisAlignment: MainAxisAlignment.end,
                    children: [
                      Text(c.title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: Colors.white)),
                      Text(c.subtitle, style: const TextStyle(fontSize: 12, color: Colors.white70)),
                    ],
                  ),
                ),
            ],
          ),
        ),
        _sectionTitle('Downloaded'),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: Column(children: [for (final t in tracks.take(3)) TrackRow(track: t, player: player)]),
        ),
        _sectionTitle('Listening history'),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: Column(children: [for (final id in _historyIds) TrackRow(track: getTrack(id), player: player)]),
        ),
        const SizedBox(height: 12),
      ],
    );
  }

  Widget _sectionTitle(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(18, 22, 18, 10),
        child: Text(t, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
      );
}
