import 'package:flutter/material.dart';
import '../data.dart';
import '../player.dart';
import '../widgets/branding.dart';
import '../widgets/cards.dart';

class SearchScreen extends StatefulWidget {
  final PlayerModel player;
  const SearchScreen({super.key, required this.player});

  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends State<SearchScreen> {
  final _controller = TextEditingController();
  String _q = '';

  List<Track> get _results {
    if (_q.isEmpty) return [];
    return tracks.where((t) =>
        t.title.toLowerCase().contains(_q) ||
        t.artist.toLowerCase().contains(_q) ||
        t.album.toLowerCase().contains(_q)).toList();
  }

  @override
  Widget build(BuildContext context) {
    final results = _results;
    return ListView(
      padding: const EdgeInsets.only(bottom: 16),
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 16, 18, 10),
          child: Row(
            children: [
              const PeachLogo(size: 26),
              const SizedBox(width: 8),
              const Text('Search', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: TextField(
            controller: _controller,
            style: const TextStyle(color: Colors.white),
            onChanged: (v) => setState(() => _q = v.trim().toLowerCase()),
            decoration: InputDecoration(
              hintText: 'Songs, artists, albums',
              hintStyle: const TextStyle(color: Color(0xFF70707B)),
              prefixIcon: const Icon(Icons.search, color: Color(0xFF70707B)),
              filled: true,
              fillColor: const Color(0xFF19191F),
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
              enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(14), borderSide: BorderSide.none),
              suffixIcon: _q.isNotEmpty
                  ? IconButton(onPressed: () { _controller.clear(); setState(() => _q = ''); }, icon: const Icon(Icons.close, color: Color(0xFF70707B)))
                  : null,
            ),
          ),
        ),
        if (_q.isEmpty) ...[
          _sectionTitle('Recent searches'),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18),
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final s in searchHistory)
                  ActionChip(label: Text(s), onPressed: () { _controller.text = s; setState(() => _q = s.toLowerCase()); }),
              ],
            ),
          ),
          const SizedBox(height: 18),
          _sectionTitle('Browse genres'),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18),
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final g in genres)
                  ActionChip(label: Text(g), onPressed: () { _controller.text = g; setState(() => _q = g.toLowerCase()); }),
              ],
            ),
          ),
          const SizedBox(height: 18),
          _sectionTitle('Trending now'),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18),
            child: Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final s in trendingSearches)
                  GestureDetector(
                    onTap: () { _controller.text = s; setState(() => _q = s.toLowerCase()); },
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                      decoration: BoxDecoration(border: Border.all(color: const Color(0xFF24242C)), borderRadius: BorderRadius.circular(999)),
                      child: Text(s, style: const TextStyle(color: Color(0xFFA4A4AE))),
                    ),
                  ),
              ],
            ),
          ),
        ] else ...[
          _sectionTitle('Results'),
          if (results.isEmpty)
            Padding(
              padding: const EdgeInsets.all(30),
              child: Column(
                children: [
                  const Text('🍑', style: TextStyle(fontSize: 40)),
                  const SizedBox(height: 8),
                  const Text('No matches in the catalogue yet', style: TextStyle(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 4),
                  const Text('In the live app, a missing track triggers a central acquisition job.', style: TextStyle(color: Color(0xFFA4A4AE), fontSize: 13), textAlign: TextAlign.center),
                ],
              ),
            )
          else
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 18),
              child: Column(children: [for (final t in results) TrackRow(track: t, player: widget.player)]),
            ),
        ],
      ],
    );
  }

  Widget _sectionTitle(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(18, 20, 18, 10),
        child: Text(t, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: Color(0xFFA4A4AE))),
      );
}
