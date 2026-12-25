import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/theme.dart';
import '../../data/repositories/library_repository.dart';
import '../../services/playback_service.dart';
import '../../widgets/artwork.dart';
import '../../widgets/state_views.dart';
import '../search/song_result_tile.dart' show SongResultTile;
import 'lyrics_sheet.dart';
import 'queue_sheet.dart';

class NowPlayingScreen extends ConsumerWidget {
  const NowPlayingScreen({super.key});

  String _formatDuration(Duration duration) {
    final total = duration.inSeconds;
    final minutes = total ~/ 60;
    final seconds = total % 60;
    return '$minutes:${seconds.toString().padLeft(2, '0')}';
  }

  Future<void> _toggleFavorite(BuildContext context, WidgetRef ref, String songId) async {
    try {
      final nowFavorite = await ref.read(libraryRepositoryProvider).toggleFavorite(FavoriteType.song, songId);
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(nowFavorite ? 'Added to favourites' : 'Removed from favourites')),
      );
    } catch (_) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not update favourites')),
      );
    }
  }

  Future<void> _pickSleepTimer(BuildContext context, WidgetRef ref) async {
    final picked = await showModalBottomSheet<Duration?>(context: context, builder: (sheetContext) {
      Widget option(String label, Duration? value) => ListTile(
            title: Text(label),
            onTap: () => Navigator.of(sheetContext).pop(value),
          );
      return SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const ListTile(title: Text('Sleep timer', style: TextStyle(fontWeight: FontWeight.w700))),
            option('Off', null),
            for (final minutes in const [5, 15, 30, 60]) option('$minutes minutes', Duration(minutes: minutes)),
          ],
        ),
      );
    });
    if (picked == null && context.mounted) {
      // Off or dismissed: the sheet returns null for Off too, so only clear when a timer was running.
    }
    if (context.mounted) {
      final current = ref.read(playbackControllerProvider).sleepTimerRemaining;
      if (picked != null) {
        ref.read(playbackControllerProvider.notifier).setSleepTimer(picked);
      } else if (current != null) {
        ref.read(playbackControllerProvider.notifier).setSleepTimer(null);
      }
    }
  }

  Future<void> _pickSpeed(BuildContext context, WidgetRef ref) async {
    final picked = await showModalBottomSheet<double>(context: context, builder: (sheetContext) {
      return SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const ListTile(title: Text('Playback speed', style: TextStyle(fontWeight: FontWeight.w700))),
            for (final speed in const [0.75, 1.0, 1.25, 1.5, 2.0])
              ListTile(
                title: Text('${speed}x'),
                onTap: () => Navigator.of(sheetContext).pop(speed),
              ),
          ],
        ),
      );
    });
    if (picked != null) {
      await ref.read(playbackControllerProvider.notifier).setSpeed(picked);
    }
  }

  Future<void> _pickCrossfade(BuildContext context, WidgetRef ref) async {
    final picked = await showModalBottomSheet<int>(context: context, builder: (sheetContext) {
      return SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const ListTile(title: Text('Crossfade', style: TextStyle(fontWeight: FontWeight.w700))),
            for (final seconds in const [0, 2, 4, 6, 8, 10, 12])
              ListTile(
                title: Text(seconds == 0 ? 'Off' : '$seconds seconds'),
                onTap: () => Navigator.of(sheetContext).pop(seconds),
              ),
          ],
        ),
      );
    });
    if (picked != null) {
      ref.read(playbackControllerProvider.notifier).setCrossfade(Duration(seconds: picked));
    }
  }

  Future<void> _saveQueueAsPlaylist(BuildContext context, WidgetRef ref) async {
    final controller = TextEditingController();
    final name = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Save queue as playlist'),
        content: TextField(
          controller: controller,
          autofocus: true,
          decoration: const InputDecoration(labelText: 'Playlist name'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialogContext).pop(), child: const Text('Cancel')),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(controller.text.trim()),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    controller.dispose();
    if (name == null || name.isEmpty || !context.mounted) return;
    try {
      final id = await ref.read(playbackControllerProvider.notifier).saveQueueAsPlaylist(name);
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(id == null ? 'Could not save the playlist' : 'Saved "$name" to your library')),
      );
    } catch (_) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Could not save the playlist')));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final playback = ref.watch(playbackControllerProvider);
    final controller = ref.read(playbackControllerProvider.notifier);
    final song = playback.currentSong;
    if (song == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Now playing')),
        body: const EmptyState(
          icon: Icons.headphones_rounded,
          title: 'Nothing is playing',
          message: 'Choose a song from Home, Search or your Library.',
        ),
      );
    }

    final durationMs = playback.duration.inMilliseconds > 0
        ? playback.duration.inMilliseconds
        : (song.durationMs ?? 0);
    final positionMs = playback.position.inMilliseconds.clamp(0, durationMs > 0 ? durationMs : 0);
    final remaining = Duration(milliseconds: (durationMs - positionMs).clamp(0, durationMs));

    return Scaffold(
      appBar: AppBar(
        leading: IconButton(
          tooltip: 'Close',
          icon: const Icon(Icons.keyboard_arrow_down_rounded),
          onPressed: () => Navigator.of(context).maybePop(),
        ),
        title: const Text('Now playing'),
        actions: [
          PopupMenuButton<String>(
            key: const Key('now-playing-menu'),
            tooltip: 'More options',
            onSelected: (value) {
              switch (value) {
                case 'share':
                  Share.share('${song.title} by ${song.artistName} on Peach Music');
                case 'sleep':
                  _pickSleepTimer(context, ref);
                case 'speed':
                  _pickSpeed(context, ref);
                case 'crossfade':
                  _pickCrossfade(context, ref);
                case 'playlist':
                  _saveQueueAsPlaylist(context, ref);
              }
            },
            itemBuilder: (context) => [
              const PopupMenuItem(value: 'share', child: Text('Share')),
              const PopupMenuItem(value: 'sleep', child: Text('Sleep timer')),
              const PopupMenuItem(value: 'speed', child: Text('Playback speed')),
              const PopupMenuItem(value: 'crossfade', child: Text('Crossfade')),
              if (playback.queue.isNotEmpty)
                const PopupMenuItem(value: 'playlist', child: Text('Save queue as playlist')),
            ],
          ),
        ],
      ),
      body: Stack(
        children: [
          // Soft peach glow behind the artwork. It keeps the dark look calm.
          Positioned(
            top: -120,
            left: 0,
            right: 0,
            child: IgnorePointer(
              child: Center(
                child: Container(
                  width: 380,
                  height: 380,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    gradient: RadialGradient(
                      colors: [
                        PeachColors.peachOrange.withAlpha(46),
                        PeachColors.peachOrange.withAlpha(0),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
          SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
          children: [
            Center(
              child: AnimatedSwitcher(
                duration: const Duration(milliseconds: 250),
                child: SongArtwork(
                  key: ValueKey(song.id),
                  artworkKey: song.artworkKey,
                  size: MediaQuery.sizeOf(context).width.clamp(200.0, 320.0) - 48,
                  radius: 24,
                ),
              ),
            ),
            const SizedBox(height: 24),
            Text(
              song.title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 4),
            Text(
              [song.artistName, if (song.albumTitle != null && song.albumTitle!.isNotEmpty) song.albumTitle!].join(' • '),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(color: PeachColors.secondaryText),
            ),
            if (playback.errorMessage != null) ...[
              const SizedBox(height: 8),
              Text(playback.errorMessage!, style: const TextStyle(color: PeachColors.error, fontSize: 13)),
            ],
            const SizedBox(height: 12),
            Slider(
              key: const Key('now-playing-seek'),
              value: positionMs.toDouble(),
              max: durationMs > 0 ? durationMs.toDouble() : 1,
              activeColor: PeachColors.peachOrange,
              inactiveColor: PeachColors.elevatedSurface,
              onChanged: durationMs > 0
                  ? (value) => controller.seek(Duration(milliseconds: value.round()))
                  : null,
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(_formatDuration(Duration(milliseconds: positionMs)), style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12)),
                  Text('-${_formatDuration(remaining)}', style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12)),
                ],
              ),
            ),
            const SizedBox(height: 8),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
              children: [
                IconButton(
                  key: const Key('now-playing-shuffle'),
                  tooltip: playback.shuffle ? 'Shuffle on' : 'Shuffle off',
                  onPressed: () => controller.setShuffle(!playback.shuffle),
                  icon: Icon(Icons.shuffle_rounded, color: playback.shuffle ? PeachColors.peachOrange : PeachColors.secondaryText),
                ),
                IconButton(
                  key: const Key('now-playing-previous'),
                  tooltip: 'Previous',
                  iconSize: 36,
                  onPressed: controller.previous,
                  icon: const Icon(Icons.skip_previous_rounded),
                ),
                SizedBox(
                  width: 68,
                  height: 68,
                  child: FilledButton(
                    key: const Key('now-playing-toggle'),
                    onPressed: controller.togglePlayPause,
                    style: FilledButton.styleFrom(
                      shape: const CircleBorder(),
                      padding: EdgeInsets.zero,
                      backgroundColor: PeachColors.peachOrange,
                    ),
                    child: Icon(
                      playback.isPlaying ? Icons.pause_rounded : Icons.play_arrow_rounded,
                      size: 36,
                      color: const Color(0xFF1A100C),
                    ),
                  ),
                ),
                IconButton(
                  key: const Key('now-playing-next'),
                  tooltip: 'Next',
                  iconSize: 36,
                  onPressed: controller.next,
                  icon: const Icon(Icons.skip_next_rounded),
                ),
                IconButton(
                  key: const Key('now-playing-repeat'),
                  tooltip: switch (playback.loopMode) {
                    LoopMode.off => 'Repeat off',
                    LoopMode.all => 'Repeat all',
                    LoopMode.one => 'Repeat one',
                  },
                  onPressed: () {
                    final next = switch (playback.loopMode) {
                      LoopMode.off => LoopMode.all,
                      LoopMode.all => LoopMode.one,
                      LoopMode.one => LoopMode.off,
                    };
                    controller.setLoopMode(next);
                  },
                  icon: Icon(
                    playback.loopMode == LoopMode.one ? Icons.repeat_one_rounded : Icons.repeat_rounded,
                    color: playback.loopMode == LoopMode.off ? PeachColors.secondaryText : PeachColors.peachOrange,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Wrap(
              alignment: WrapAlignment.center,
              spacing: 4,
              runSpacing: 4,
              children: [
                TextButton.icon(
                  key: const Key('now-playing-favorite'),
                  onPressed: () => _toggleFavorite(context, ref, song.id),
                  icon: const Icon(Icons.favorite_border_rounded, size: 20),
                  label: const Text('Favourite'),
                ),
                TextButton.icon(
                  key: const Key('now-playing-lyrics'),
                  onPressed: () => showLyricsSheet(
                    context,
                    title: song.title,
                    artist: song.artistName,
                    durationMs: durationMs > 0 ? durationMs : song.durationMs,
                  ),
                  icon: const Icon(Icons.lyrics_rounded, size: 20),
                  label: const Text('Lyrics'),
                ),
                TextButton.icon(
                  key: const Key('now-playing-queue'),
                  onPressed: () => showModalBottomSheet<void>(
                    context: context,
                    isScrollControlled: true,
                    builder: (_) => const QueueSheet(),
                  ),
                  icon: const Icon(Icons.queue_music_rounded, size: 20),
                  label: Text('Queue (${playback.queue.length})'),
                ),
              ],
            ),
            if (playback.sleepTimerRemaining != null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  'Sleep timer: ${_formatDuration(playback.sleepTimerRemaining!)}',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12),
                ),
              ),
            if (playback.speed != 1.0 || playback.crossfade > Duration.zero)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  [
                    if (playback.speed != 1.0) 'Speed ${playback.speed}x',
                    if (playback.crossfade > Duration.zero) 'Crossfade ${playback.crossfade.inSeconds}s',
                  ].join(' • '),
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: PeachColors.mutedText, fontSize: 12),
                ),
              ),
          ],
        ),
          ),
        ],
      ),
    );
  }
}
