import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../data/models/song.dart';
import '../../data/repositories/library_repository.dart';
import '../../widgets/state_views.dart';

/// Asks for a playlist name and creates it. Returns the new playlist id.
Future<String?> showCreatePlaylistDialog(BuildContext context, WidgetRef ref) async {
  final controller = TextEditingController();
  final name = await showDialog<String>(
    context: context,
    builder: (dialogContext) => AlertDialog(
      title: const Text('New playlist'),
      content: TextField(
        key: const Key('playlist-name-field'),
        controller: controller,
        autofocus: true,
        decoration: const InputDecoration(labelText: 'Playlist name'),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(dialogContext).pop(), child: const Text('Cancel')),
        FilledButton(
          key: const Key('playlist-create-confirm'),
          onPressed: () => Navigator.of(dialogContext).pop(controller.text.trim()),
          child: const Text('Create'),
        ),
      ],
    ),
  );
  controller.dispose();
  if (name == null || name.isEmpty || !context.mounted) return null;
  try {
    final id = await ref.read(libraryRepositoryProvider).createPlaylist(name);
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Created "$name"')));
    }
    return id;
  } catch (_) {
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not create the playlist')),
      );
    }
    return null;
  }
}

/// Bottom sheet that adds one song to an existing playlist or a new one.
Future<void> showAddToPlaylistSheet(BuildContext context, WidgetRef ref, Song song) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    builder: (_) => _AddToPlaylistSheet(song: song),
  );
}

class _AddToPlaylistSheet extends ConsumerStatefulWidget {
  const _AddToPlaylistSheet({required this.song});

  final Song song;

  @override
  ConsumerState<_AddToPlaylistSheet> createState() => _AddToPlaylistSheetState();
}

class _AddToPlaylistSheetState extends ConsumerState<_AddToPlaylistSheet> {
  bool _loading = true;
  String? _error;
  List<PlaylistSummary> _playlists = const [];
  String? _busyPlaylistId;

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    try {
      final playlists = await ref.read(libraryRepositoryProvider).listPlaylists();
      if (!mounted) return;
      setState(() {
        _playlists = playlists;
        _loading = false;
        _error = null;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load your playlists';
        _loading = false;
      });
    }
  }

  Future<void> _addTo(String playlistId, String playlistName) async {
    setState(() => _busyPlaylistId = playlistId);
    try {
      await ref.read(libraryRepositoryProvider).addSongToPlaylist(playlistId, widget.song.id);
      if (!mounted) return;
      Navigator.of(context).pop();
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Added to $playlistName')));
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busyPlaylistId = null;
        _error = 'Could not add the song to that playlist';
      });
    }
  }

  Future<void> _createAndAdd() async {
    final newId = await showCreatePlaylistDialog(context, ref);
    if (newId == null || !mounted) return;
    await _addTo(newId, 'your new playlist');
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.6,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'Add to playlist',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                    ),
                  ),
                  TextButton.icon(
                    key: const Key('add-to-new-playlist'),
                    onPressed: _createAndAdd,
                    icon: const Icon(Icons.add_rounded),
                    label: const Text('New'),
                  ),
                ],
              ),
            ),
            Expanded(child: _buildBody()),
          ],
        ),
      ),
    );
  }

  Widget _buildBody() {
    if (_loading) return const LoadingView();
    if (_error != null && _playlists.isEmpty) {
      return ErrorStateView(message: _error!, onRetry: _load);
    }
    if (_playlists.isEmpty) {
      return EmptyState(
        icon: Icons.queue_music_rounded,
        title: 'No playlists yet',
        message: 'Create a playlist and this song goes in first.',
        action: FilledButton(onPressed: _createAndAdd, child: const Text('New playlist')),
      );
    }
    return Column(
      children: [
        if (_error != null)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Text(_error!, style: const TextStyle(color: PeachColors.error, fontSize: 12)),
          ),
        Expanded(
          child: ListView.separated(
            itemCount: _playlists.length,
            separatorBuilder: (_, __) => const Divider(height: 1, indent: 16),
            itemBuilder: (context, index) {
              final playlist = _playlists[index];
              return ListTile(
                leading: const Icon(Icons.queue_music_rounded, color: PeachColors.peachOrange),
                title: Text(playlist.name),
                subtitle: Text(
                  '${playlist.songCount} ${playlist.songCount == 1 ? 'song' : 'songs'}',
                  style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12),
                ),
                trailing: _busyPlaylistId == playlist.id
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Icon(Icons.add_rounded),
                onTap: _busyPlaylistId == null ? () => _addTo(playlist.id, playlist.name) : null,
              );
            },
          ),
        ),
      ],
    );
  }
}
