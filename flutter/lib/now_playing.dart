import 'package:flutter/material.dart';
import 'data.dart';
import 'player.dart';

class NowPlaying extends StatelessWidget {
  final PlayerModel player;
  final VoidCallback onClose;
  const NowPlaying({super.key, required this.player, required this.onClose});

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: player,
      builder: (_, __) {
        final t = player.current!;
        final pct = (player.progress / t.duration).clamp(0.0, 1.0);
        return Container(
          color: const Color(0xFF101014),
          padding: const EdgeInsets.fromLTRB(18, 18, 18, 28),
          child: SafeArea(
            child: Column(
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    IconButton(onPressed: onClose, icon: const Icon(Icons.keyboard_arrow_down, color: Colors.white)),
                    const Text('NOW PLAYING', style: TextStyle(letterSpacing: 1.5, fontSize: 12, color: Color(0xFFA4A4AE))),
                    IconButton(onPressed: () {}, icon: const Icon(Icons.more_vert, color: Colors.white)),
                  ],
                ),
                const SizedBox(height: 12),
                Expanded(
                  child: Container(
                    decoration: BoxDecoration(gradient: coverGradient(t.seed), borderRadius: BorderRadius.circular(24)),
                    boxShadow: const [BoxShadow(color: Color(0x55F47759), blurRadius: 50, offset: Offset(0, 20))],
                  ),
                ),
                const SizedBox(height: 22),
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(t.title, style: const TextStyle(fontSize: 23, fontWeight: FontWeight.w800)),
                          const SizedBox(height: 4),
                          Text(t.artist, style: const TextStyle(fontSize: 16, color: Color(0xFFA4A4AE))),
                        ],
                      ),
                    ),
                    IconButton(onPressed: () {}, icon: const Icon(Icons.favorite_border, color: Colors.white)),
                  ],
                ),
                const SizedBox(height: 14),
                SliderTheme(
                  data: SliderTheme.of(context).copyWith(
                    thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 6),
                    trackHeight: 5,
                  ),
                  child: Slider(
                    value: player.progress.toDouble().clamp(0, t.duration.toDouble()),
                    min: 0,
                    max: t.duration.toDouble(),
                    activeColor: const Color(0xFFFF9B79),
                    inactiveColor: Colors.white12,
                    onChanged: (v) => player.seek(v.round()),
                  ),
                ),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(fmt(player.progress), style: const TextStyle(color: Color(0xFF70707B), fontSize: 12)),
                    Text(fmt(t.duration), style: const TextStyle(color: Color(0xFF70707B), fontSize: 12)),
                  ],
                ),
                const SizedBox(height: 16),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceAround,
                  children: [
                    IconButton(onPressed: () {}, icon: const Icon(Icons.shuffle, color: Color(0xFF70707B))),
                    IconButton(onPressed: player.prev, icon: const Icon(Icons.skip_previous, color: Colors.white, size: 34)),
                    Container(
                      width: 66,
                      height: 66,
                      decoration: const BoxDecoration(color: Color(0xFFFF9B79), shape: BoxShape.circle),
                      child: IconButton(
                        onPressed: player.toggle,
                        icon: Icon(player.isPlaying ? Icons.pause : Icons.play_arrow, color: const Color(0xFF2A1410), size: 30),
                      ),
                    ),
                    IconButton(onPressed: player.next, icon: const Icon(Icons.skip_next, color: Colors.white, size: 34)),
                    IconButton(onPressed: () {}, icon: const Icon(Icons.repeat, color: Color(0xFF70707B))),
                  ],
                ),
                const SizedBox(height: 16),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceAround,
                  children: [
                    IconButton(onPressed: () {}, icon: const Icon(Icons.lyrics_outlined, color: Color(0xFFA4A4AE))),
                    IconButton(onPressed: () {}, icon: const Icon(Icons.playlist_play, color: Color(0xFFA4A4AE))),
                    IconButton(onPressed: () {}, icon: const Icon(Icons.devices, color: Color(0xFFA4A4AE))),
                  ],
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
