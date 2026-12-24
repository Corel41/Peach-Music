import 'package:flutter/material.dart';

import '../../core/theme.dart';
import '../../data/models/song.dart';
import '../../widgets/artwork.dart';

/// One search result or catalogue row with an overflow menu.
class SongResultTile extends StatelessWidget {
  const SongResultTile({
    super.key,
    required this.song,
    this.onTap,
    this.onPlay,
    this.onAddToQueue,
    this.onAddToPlaylist,
    this.onDownload,
    this.onShare,
    this.trailing,
  });

  final Song song;
  final VoidCallback? onTap;
  final VoidCallback? onPlay;
  final VoidCallback? onAddToQueue;
  final VoidCallback? onAddToPlaylist;
  final VoidCallback? onDownload;
  final VoidCallback? onShare;
  final Widget? trailing;

  static String formatDuration(int? ms) {
    if (ms == null || ms <= 0) return '--:--';
    final totalSeconds = ms ~/ 1000;
    final minutes = totalSeconds ~/ 60;
    final seconds = totalSeconds % 60;
    return '$minutes:${seconds.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final subtitle = [
      song.artistName,
      if (song.albumTitle != null && song.albumTitle!.isNotEmpty) song.albumTitle!,
    ].join(' • ');
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        child: Row(
          children: [
            SongArtwork(artworkKey: song.artworkKey, size: 52),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    song.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    subtitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: PeachColors.secondaryText, fontSize: 13),
                  ),
                ],
              ),
            ),
            if (trailing != null) trailing!,
            if (onPlay != null || onAddToQueue != null || onAddToPlaylist != null || onDownload != null || onShare != null)
              PopupMenuButton<String>(
                key: Key('song-menu-${song.id}'),
                tooltip: 'More actions',
                icon: const Icon(Icons.more_vert_rounded, color: PeachColors.secondaryText),
                onSelected: (value) {
                  switch (value) {
                    case 'play':
                      onPlay?.call();
                    case 'queue':
                      onAddToQueue?.call();
                    case 'playlist':
                      onAddToPlaylist?.call();
                    case 'download':
                      onDownload?.call();
                    case 'share':
                      onShare?.call();
                  }
                },
                itemBuilder: (context) => [
                  if (onPlay != null) const PopupMenuItem(value: 'play', child: Text('Play')),
                  if (onAddToQueue != null) const PopupMenuItem(value: 'queue', child: Text('Add to queue')),
                  if (onAddToPlaylist != null)
                    const PopupMenuItem(value: 'playlist', child: Text('Add to playlist')),
                  if (onDownload != null) const PopupMenuItem(value: 'download', child: Text('Download')),
                  if (onShare != null) const PopupMenuItem(value: 'share', child: Text('Share')),
                ],
              )
            else
              Text(
                formatDuration(song.durationMs),
                style: const TextStyle(color: PeachColors.mutedText, fontSize: 12),
              ),
          ],
        ),
      ),
    );
  }
}
