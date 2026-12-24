import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../data/models/song.dart';
import '../../data/repositories/library_repository.dart';
import '../../services/playback_service.dart';
import '../../widgets/artwork.dart';
import '../../widgets/state_views.dart';
import '../search/song_result_tile.dart' show SongResultTile;
import 'playlist_editor_sheet.dart';

/// Playlists tab: create, rename, duplicate, delete and open playlists.
class PlaylistsView extends ConsumerStatefulWidget {
  const PlaylistsView({super.key});

  @override
  ConsumerState<PlaylistsView> createState() => _PlaylistsViewState();
}

class _PlaylistsViewState extends ConsumerState<PlaylistsView> {
  bool _loading = true;
  String? _error;
  List<PlaylistSummary> _playlists = const [];

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    if (mounted) setState(() => _error = null);
    try {
      final playlists = await ref.read(libraryRepositoryProvider).listPlaylists();
      if (!mounted) return;
      setState(() {
        _playlists = playlists;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load your playlists';
        _loading = false;
      });
    }
  }

  Future<void> _create() async {
    final id = await showCreatePlaylistDialog(context, ref);
    if (id != null) await _load();
  }

  Future<void> _rename(PlaylistSummary playlist) async {
    final controller = TextEditingController(text: playlist.name);
    final name = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Rename playlist'),
        content: TextField(
          controller: controller,
          autofocus: true,
          decoration: const InputDecoration(labelText: 'Playlist name'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialogContext).pop(), child: const Text('Cancel')),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(controller.text.trim()),
            child: const Text('Rename'),
          ),
        ],
      ),
    );
    controller.dispose();
    if (name == null || name.isEmpty || !mounted) return;
    try {
      await ref.read(libraryRepositoryProvider).renamePlaylist(playlist.id, name);
      await _load();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not rename the playlist')),
        );
      }
    }
  }

  Future<void> _duplicate(PlaylistSummary playlist) async {
    try {
      await ref.read(libraryRepositoryProvider).duplicatePlaylist(playlist.id);
      await _load();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not duplicate the playlist')),
        );
      }
    }
  }

  Future<void> _delete(PlaylistSummary playlist) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Delete playlist?'),
        content: Text('"${playlist.name}" and its song list will be removed from your library.'),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialogContext).pop(false), child: const Text('Cancel')),
          FilledButton(
            key: const Key('playlist-delete-confirm'),
            style: FilledButton.styleFrom(backgroundColor: PeachColors.error, foregroundColor: PeachColors.primaryText),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    try {
      await ref.read(libraryRepositoryProvider).deletePlaylist(playlist.id);
      await _load();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not delete the playlist')),
        );
      }
    }
  }

  void _open(PlaylistSummary playlist) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => PlaylistScreen(playlistId: playlist.id)),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const LoadingView();
    if (_error != null) return ErrorStateView(message: _error!, onRetry: _load);
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  _playlists.isEmpty ? 'Your playlists' : '${_playlists.length} playlists',
                  style: const TextStyle(color: PeachColors.secondaryText, fontSize: 13),
                ),
              ),
              FilledButton.icon(
                key: const Key('new-playlist'),
                onPressed: _create,
                icon: const Icon(Icons.add_rounded, size: 18),
                label: const Text('New playlist'),
              ),
            ],
          ),
        ),
        Expanded(
          child: _playlists.isEmpty
              ? EmptyState(
                  icon: Icons.queue_music_rounded,
                  title: 'No playlists yet',
                  message: 'Make a playlist for the songs you love.',
                  action: FilledButton(onPressed: _create, child: const Text('New playlist')),
                )
              : ListView.separated(
                  padding: const EdgeInsets.only(top: 4, bottom: 24),
                  itemCount: _playlists.length,
                  separatorBuilder: (_, __) => const Divider(height: 1, indent: 72),
                  itemBuilder: (context, index) {
                    final playlist = _playlists[index];
                    return ListTile(
                      leading: Container(
                        width: 48,
                        height: 48,
                        decoration: BoxDecoration(
                          color: PeachColors.elevatedSurface,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: const Icon(Icons.queue_music_rounded, color: PeachColors.peachOrange),
                      ),
                      title: Text(playlist.name, maxLines: 1, overflow: TextOverflow.ellipsis),
                      subtitle: Text(
                        '${playlist.songCount} ${playlist.songCount == 1 ? 'song' : 'songs'}',
                        style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12),
                      ),
                      onTap: () => _open(playlist),
                      trailing: PopupMenuButton<String>(
                        key: Key('playlist-menu-${playlist.id}'),
                        tooltip: 'Playlist options',
                        onSelected: (value) {
                          switch (value) {
                            case 'rename':
                              _rename(playlist);
                            case 'duplicate':
                              _duplicate(playlist);
                            case 'delete':
                              _delete(playlist);
                          }
                        },
                        itemBuilder: (context) => const [
                          PopupMenuItem(value: 'rename', child: Text('Rename')),
                          PopupMenuItem(value: 'duplicate', child: Text('Duplicate')),
                          PopupMenuItem(value: 'delete', child: Text('Delete')),
                        ],
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }
}

/// One playlist with ordered songs. Drag a handle to reorder.
class PlaylistScreen extends ConsumerStatefulWidget {
  const PlaylistScreen({super.key, required this.playlistId});

  final String playlistId;

  @override
  ConsumerState<PlaylistScreen> createState() => _PlaylistScreenState();
}

class _PlaylistScreenState extends ConsumerState<PlaylistScreen> {
  bool _loading = true;
  String? _error;
  PlaylistWithSongs? _data;
  List<Song> _songs = const [];

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    if (mounted) setState(() => _error = null);
    try {
      final data = await ref.read(libraryRepositoryProvider).getPlaylistWithSongs(widget.playlistId);
      if (!mounted) return;
      setState(() {
        _data = data;
        _songs = data.songs;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load this playlist';
        _loading = false;
      });
    }
  }

  Future<void> _reorder(int oldIndex, int newIndex) async {
    final target = newIndex > oldIndex ? newIndex - 1 : newIndex;
    final reordered = List<Song>.of(_songs);
    final moved = reordered.removeAt(oldIndex);
    reordered.insert(target.clamp(0, reordered.length), moved);
    final previous = _songs;
    setState(() => _songs = reordered);
    try {
      await ref.read(libraryRepositoryProvider).reorderPlaylist(
            widget.playlistId,
            reordered.map((song) => song.id).toList(),
          );
    } catch (_) {
      if (!mounted) return;
      setState(() => _songs = previous);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not save the new order')),
      );
    }
  }

  Future<void> _remove(Song song) async {
    try {
      await ref.read(libraryRepositoryProvider).removeSongFromPlaylist(widget.playlistId, song.id);
      await _load();
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not remove the song')),
      );
    }
  }

  Future<void> _rename() async {
    final data = _data;
    if (data == null) return;
    final controller = TextEditingController(text: data.playlist.name);
    final name = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Rename playlist'),
        content: TextField(controller: controller, autofocus: true, decoration: const InputDecoration(labelText: 'Playlist name')),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialogContext).pop(), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(dialogContext).pop(controller.text.trim()), child: const Text('Rename')),
        ],
      ),
    );
    controller.dispose();
    if (name == null || name.isEmpty || !mounted) return;
    await ref.read(libraryRepositoryProvider).renamePlaylist(widget.playlistId, name);
    await _load();
  }

  Future<void> _delete() async {
    final data = _data;
    if (data == null) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Delete playlist?'),
        content: Text('"${data.playlist.name}" and its song list will be removed from your library.'),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialogContext).pop(false), child: const Text('Cancel')),
          FilledButton(
            key: const Key('playlist-delete-confirm'),
            style: FilledButton.styleFrom(backgroundColor: PeachColors.error, foregroundColor: PeachColors.primaryText),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    try {
      await ref.read(libraryRepositoryProvider).deletePlaylist(widget.playlistId);
      if (mounted) Navigator.of(context).pop();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Could not delete the playlist')));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final playlist = _data?.playlist;
    return Scaffold(
      appBar: AppBar(
        title: Text(playlist?.name ?? 'Playlist'),
        actions: [
          PopupMenuButton<String>(
            key: const Key('playlist-detail-menu'),
            tooltip: 'Playlist options',
            onSelected: (value) {
              switch (value) {
                case 'rename':
                  _rename();
                case 'duplicate':
                  ref.read(libraryRepositoryProvider).duplicatePlaylist(widget.playlistId).then((_) {
                    if (mounted) _load();
                  }).catchError((_) {});
                case 'delete':
                  _delete();
              }
            },
            itemBuilder: (context) => const [
              PopupMenuItem(value: 'rename', child: Text('Rename')),
              PopupMenuItem(value: 'duplicate', child: Text('Duplicate')),
              PopupMenuItem(value: 'delete', child: Text('Delete')),
            ],
          ),
        ],
      ),
      body: _buildBody(context),
    );
  }

  Widget _buildBody(BuildContext context) {
    if (_loading) return const LoadingView();
    if (_error != null) return ErrorStateView(message: _error!, onRetry: _load);
    if (_songs.isEmpty) {
      return const EmptyState(
        icon: Icons.music_note_outlined,
        title: 'This playlist is empty',
        message: 'Use the song menu to add songs to this playlist.',
      );
    }
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  '${_songs.length} ${_songs.length == 1 ? 'song' : 'songs'}',
                  style: const TextStyle(color: PeachColors.secondaryText, fontSize: 13),
                ),
              ),
              FilledButton.icon(
                key: const Key('playlist-play-all'),
                onPressed: () => ref.read(playbackControllerProvider.notifier).setQueue(_songs, 0),
                icon: const Icon(Icons.play_arrow_rounded),
                label: const Text('Play all'),
              ),
            ],
          ),
        ),
        Expanded(
          child: ReorderableListView.builder(
            padding: const EdgeInsets.only(bottom: 24),
            itemCount: _songs.length,
            onReorder: _reorder,
            itemBuilder: (context, index) {
              final song = _songs[index];
              return Material(
                key: ValueKey('playlist-song-${song.id}'),
                color: Colors.transparent,
                child: ListTile(
                  leading: SongArtwork(artworkKey: song.artworkKey, size: 44, radius: 10),
                  title: Text(song.title, maxLines: 1, overflow: TextOverflow.ellipsis),
                  subtitle: Text(song.artistName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12)),
                  onTap: () => ref.read(playbackControllerProvider.notifier).setQueue(_songs, index),
                  trailing: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      IconButton(
                        tooltip: 'Remove from playlist',
                        onPressed: () => _remove(song),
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
}
