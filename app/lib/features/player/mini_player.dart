import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../services/playback_service.dart';
import '../../widgets/artwork.dart';

/// Compact player above the navigation bar. Hidden while nothing is playing.
class MiniPlayer extends ConsumerWidget {
  const MiniPlayer({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final playback = ref.watch(playbackControllerProvider);
    final song = playback.currentSong;
    if (song == null) return const SizedBox.shrink();
    final progress = playback.duration.inMilliseconds > 0
        ? (playback.position.inMilliseconds / playback.duration.inMilliseconds).clamp(0.0, 1.0)
        : 0.0;
    return Material(
      key: const Key('mini-player'),
      color: PeachColors.elevatedSurface,
      child: InkWell(
        onTap: () => context.push('/now-playing'),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            LinearProgressIndicator(
              value: progress,
              minHeight: 2,
              color: PeachColors.peachOrange,
              backgroundColor: PeachColors.secondaryBackground,
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 6, 4, 6),
              child: Row(
                children: [
                  SongArtwork(artworkKey: song.artworkKey, size: 40, radius: 8),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          song.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                        ),
                        Text(
                          song.artistName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: PeachColors.secondaryText, fontSize: 11),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    key: const Key('mini-player-toggle'),
                    tooltip: playback.isPlaying ? 'Pause' : 'Play',
                    onPressed: () => ref.read(playbackControllerProvider.notifier).togglePlayPause(),
                    icon: Icon(playback.isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
