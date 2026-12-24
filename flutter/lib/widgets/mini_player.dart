import 'package:flutter/material.dart';
import 'data.dart';
import 'player.dart';

class MiniPlayer extends StatelessWidget {
  final PlayerModel player;
  final VoidCallback onTap;
  const MiniPlayer({super.key, required this.player, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedBuilder(
        animation: player,
        builder: (_, __) {
          final t = player.current!;
          final pct = (player.progress / t.duration).clamp(0.0, 1.0);
          return Container(
            height: 68,
            margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            decoration: BoxDecoration(
              color: const Color(0xFF24242C),
              borderRadius: BorderRadius.circular(16),
              boxShadow: const [BoxShadow(color: Colors.black45, blurRadius: 18, offset: Offset(0, 6))],
            ),
            child: Stack(
              children: [
                Row(
                  children: [
                    const SizedBox(width: 10),
                    Container(
                      width: 48,
                      height: 48,
                      decoration: BoxDecoration(gradient: coverGradient(t.seed), borderRadius: BorderRadius.circular(10)),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(t.title, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14), maxLines: 1, overflow: TextOverflow.ellipsis),
                          Text(t.artist, style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12), maxLines: 1, overflow: TextOverflow.ellipsis),
                        ],
                      ),
                    ),
                    IconButton(
                      onPressed: player.toggle,
                      icon: Icon(player.isPlaying ? Icons.pause : Icons.play_arrow, color: const Color(0xFFFF9B79)),
                    ),
                    const SizedBox(width: 4),
                  ],
                ),
                Positioned(
                  left: 10,
                  right: 10,
                  top: 0,
                  child: Container(height: 3, decoration: BoxDecoration(color: Colors.white12, borderRadius: BorderRadius.circular(3))),
                ),
                Positioned(
                  left: 10,
                  right: 10,
                  top: 0,
                  child: FractionallySizedBox(
                    widthFactor: pct,
                    child: Container(height: 3, decoration: BoxDecoration(color: const Color(0xFFFF9B79), borderRadius: BorderRadius.circular(3))),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
