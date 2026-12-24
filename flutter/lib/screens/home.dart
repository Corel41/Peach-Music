import 'package:flutter/material.dart';
import 'data.dart';
import 'player.dart';
import 'widgets/branding.dart';
import 'widgets/cards.dart';

class HomeScreen extends StatelessWidget {
  final PlayerModel player;
  const HomeScreen({super.key, required this.player});

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.only(bottom: 16),
      children: [
        _header(),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(greeting(), style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
              const Text('Start your day with something fresh.', style: TextStyle(color: Color(0xFFA4A4AE), fontSize: 14)),
            ],
          ),
        ),
        _banner(),
        _section('Made for you', [
          for (final id in madeForYou) MediaCard(track: getTrack(id), player: player),
        ]),
        _section('Recently played', [
          for (final id in recent) MediaCard(track: getTrack(id), player: player, subtitle: getTrack(id).album),
        ]),
        _collections(),
        _sectionTitle('Popular in Kenya'),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: Column(children: [for (final t in tracks.take(6)) TrackRow(track: t, player: player)]),
        ),
        const SizedBox(height: 12),
      ],
    );
  }

  Widget _header() => Padding(
        padding: const EdgeInsets.fromLTRB(18, 16, 18, 8),
        child: Row(
          children: [
            const PeachLogo(size: 26),
            const SizedBox(width: 8),
            const Text('Peach ', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
            const Text('Music', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: Color(0xFFFF9B79))),
            const Spacer(),
            Container(
              width: 40, height: 40,
              decoration: const BoxDecoration(color: Color(0xFF24242C), shape: BoxShape.circle),
              child: const Icon(Icons.notifications_outlined, size: 20),
            ),
          ],
        ),
      );

  Widget _banner() => Padding(
        padding: const EdgeInsets.fromLTRB(18, 12, 18, 4),
        child: Container(
          decoration: BoxDecoration(gradient: const LinearGradient(colors: [Color(0xFFF47759), Color(0xFFFF9B79)]), borderRadius: BorderRadius.circular(24)),
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Peach Flow is ready', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Color(0xFF2A1410))),
              const SizedBox(height: 2),
              const Text('Continuous personalised listening, just for you.', style: TextStyle(fontSize: 13, color: Color(0xDD2A1410))),
            ],
          ),
        ),
      );

  Widget _section(String title, List<Widget> children) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _sectionTitle(title),
          SizedBox(
            height: 218,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 18),
              itemCount: children.length,
              separatorBuilder: (_, __) => const SizedBox(width: 14),
              itemBuilder: (_, i) => children[i],
            ),
          ),
        ],
      );

  Widget _sectionTitle(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(18, 22, 18, 10),
        child: Text(t, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
      );

  Widget _collections() => Padding(
        padding: const EdgeInsets.fromLTRB(18, 22, 18, 4),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            _sectionTitle('Your collections'),
            GridView.count(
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
          ],
        ),
      );
}
