import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../data/models/song.dart';
import '../../data/repositories/catalogue_repository.dart';
import '../../services/playback_service.dart';
import '../../widgets/artwork.dart';
import '../../widgets/state_views.dart';
import '../search/song_result_tile.dart' show SongResultTile;

/// Queue with drag handles, remove, play-next/add, clear and save-as-playlist.
/// Use [embedded] true when shown as a full route instead of a bottom sheet.
class QueueSheet extends ConsumerWidget {
  const QueueSheet({super.key, this.embedded = false});

  final bool embedded;

  Future<void> _saveAsPlaylist(BuildContext context, WidgetRef ref) async {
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
            key: const Key('queue-save-confirm'),
            onPressed: () => Navigator.of(dialogContext).pop(controller.text.trim()),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    controller.dispose();
    if (name == null || name.isEmpty || !context.mounted) return;
    try {
      final playlistId = await ref.read(playbackControllerProvider.notifier).saveQueueAsPlaylist(name);
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(playlistId == null ? 'Could not save the playlist' : 'Saved "$name" to your library')),
      );
    } catch (_) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Could not save the playlist')));
    }
  }

  Future<void> _addSongs(BuildContext context, WidgetRef ref) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const _AddToQueueSheet(),
    );
  }

  Widget _body(BuildContext context, WidgetRef ref, PlaybackState playback) {
    final controller = ref.read(playbackControllerProvider.notifier);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 8, 4),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  'Queue • ${playback.queue.length}',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                ),
              ),
              IconButton(
                tooltip: 'Add songs',
                onPressed: () => _addSongs(context, ref),
                icon: const Icon(Icons.add_rounded),
              ),
              IconButton(
                tooltip: 'Save as playlist',
                onPressed: playback.queue.isEmpty ? null : () => _saveAsPlaylist(context, ref),
                icon: const Icon(Icons.playlist_add_check_rounded),
              ),
              TextButton(
                key: const Key('queue-clear'),
                onPressed: playback.queue.isEmpty ? null : () => controller.clearQueue(),
                child: const Text('Clear'),
              ),
            ],
          ),
        ),
        Expanded(
          child: playback.queue.isEmpty
              ? const EmptyState(
                  icon: Icons.queue_music_rounded,
                  title: 'The queue is empty',
                  message: 'Add a song with its menu to start a queue.',
                )
              : ReorderableListView.builder(
                  padding: const EdgeInsets.only(bottom: 16),
                  itemCount: playback.queue.length,
                  onReorder: (oldIndex, newIndex) {
                    final target = newIndex > oldIndex ? newIndex - 1 : newIndex;
                    controller.move(oldIndex, target);
                  },
                  itemBuilder: (context, index) {
                    final song = playback.queue[index];
                    final isCurrent = index == playback.index;
                    return Material(
                      key: ValueKey('queue-${song.id}-$index'),
                      color: Colors.transparent,
                      child: ListTile(
                        onTap: () => controller.playAt(index),
                        leading: SongArtwork(artworkKey: song.artworkKey, size: 44, radius: 10),
                        title: Text(
                          song.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontWeight: isCurrent ? FontWeight.w700 : FontWeight.w500,
                            color: isCurrent ? PeachColors.peachOrange : PeachColors.primaryText,
                          ),
                        ),
                        subtitle: Text(
                          song.artistName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12),
                        ),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            IconButton(
                              tooltip: 'Play next',
                              onPressed: isCurrent ? null : () => controller.playNext(song),
                              icon: const Icon(Icons.vertical_align_top_rounded, size: 20),
                            ),
                            IconButton(
                              tooltip: 'Remove',
                              onPressed: () => controller.removeAt(index),
                              icon: const Icon(Icons.close_rounded, size: 20),
                            ),
                            ReorderableDragStartListener(
                              index: index,
                              child: const Padding(
                                padding: EdgeInsets.all(8),
                                child: Icon(Icons.drag_handle_rounded, color: PeachColors.mutedText),
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final playback = ref.watch(playbackControllerProvider);
    if (embedded) {
      return Scaffold(
        appBar: AppBar(title: const Text('Queue')),
        body: _body(context, ref, playback),
      );
    }
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.72,
        child: _body(context, ref, playback),
      ),
    );
  }
}

class _AddToQueueSheet extends ConsumerWidget {
  const _AddToQueueSheet();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final recent = ref.watch(_recentForQueueProvider);
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.6,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
              child: Text(
                'Add to queue',
                style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
            ),
            Expanded(
              child: recent.when(
                loading: () => const LoadingView(),
                error: (error, stack) => const EmptyState(
                  icon: Icons.cloud_off_rounded,
                  title: 'Songs are not available',
                  message: 'Check your connection and try again.',
                ),
                data: (songs) {
                  if (songs.isEmpty) {
                    return const EmptyState(
                      icon: Icons.music_note_outlined,
                      title: 'No songs yet',
                      message: 'Search for a song to add it to the catalogue.',
                    );
                  }
                  return ListView.separated(
                    padding: const EdgeInsets.only(bottom: 16),
                    itemCount: songs.length,
                    separatorBuilder: (_, __) => const Divider(height: 1, indent: 80),
                    itemBuilder: (context, index) {
                      final song = songs[index];
                      return SongResultTile(
                        song: song,
                        trailing: IconButton(
                          tooltip: 'Add to queue',
                          onPressed: () {
                            ref.read(playbackControllerProvider.notifier).addToQueue(song);
                            Navigator.of(context).pop();
                          },
                          icon: const Icon(Icons.add_rounded, color: PeachColors.peachOrange),
                        ),
                      );
                    },
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

final _recentForQueueProvider = FutureProvider<List<Song>>((ref) async {
  return ref.read(catalogueRepositoryProvider).recentCatalogue();
});
