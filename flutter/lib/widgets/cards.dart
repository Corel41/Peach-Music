import 'package:flutter/material.dart';
import 'data.dart';
import 'player.dart';

class MediaCard extends StatelessWidget {
  final Track track;
  final PlayerModel player;
  final String? subtitle;
  const MediaCard({super.key, required this.track, required this.player, this.subtitle});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 150,
      child: AnimatedBuilder(
        animation: player,
        builder: (_, __) {
          final isThis = player.current?.id == track.id;
          final playingThis = isThis && player.isPlaying;
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              GestureDetector(
                onTap: () => isThis ? player.toggle() : player.playTrack(track),
                child: Container(
                  width: 150,
                  height: 150,
                  decoration: BoxDecoration(
                    gradient: coverGradient(track.seed),
                    borderRadius: BorderRadius.circular(16),
                    boxShadow: const [BoxShadow(color: Colors.black45, blurRadius: 16, offset: Offset(0, 8))],
                  ),
                  child: Center(
                    child: Container(
                      width: 44,
                      height: 44,
                      decoration: const BoxDecoration(color: Color(0xFFFF9B79), shape: BoxShape.circle),
                      child: Icon(playingThis ? Icons.pause : Icons.play_arrow, color: const Color(0xFF2A1410), size: 22),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 8),
              Text(track.title, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14), maxLines: 1, overflow: TextOverflow.ellipsis),
              Text(subtitle ?? track.artist, style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12), maxLines: 1, overflow: TextOverflow.ellipsis),
            ],
          );
        },
      ),
    );
  }
}

class TrackRow extends StatelessWidget {
  final Track track;
  final PlayerModel player;
  const TrackRow({super.key, required this.track, required this.player});

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: player,
      builder: (_, __) {
        final isThis = player.current?.id == track.id;
        final playingThis = isThis && player.isPlaying;
        return Row(
          children: [
            GestureDetector(
              onTap: () => isThis ? player.toggle() : player.playTrack(track),
              child: Container(
                width: 52,
                height: 52,
                decoration: BoxDecoration(gradient: coverGradient(track.seed), borderRadius: BorderRadius.circular(10)),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(track.title, style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15, color: isThis ? const Color(0xFFFF9B79) : Colors.white), maxLines: 1, overflow: TextOverflow.ellipsis),
                  Text(track.artist, style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 13), maxLines: 1, overflow: TextOverflow.ellipsis),
                ],
              ),
            ),
            IconButton(
              onPressed: () => isThis ? player.toggle() : player.playTrack(track),
              icon: Icon(
                playingThis ? Icons.pause_circle_filled : Icons.play_circle_outline,
                color: playingThis ? const Color(0xFFFF9B79) : Colors.white,
              ),
            ),
            IconButton(onPressed: () {}, icon: const Icon(Icons.more_vert, color: Color(0xFF70707B))),
          ],
        );
      },
    );
  }
}
