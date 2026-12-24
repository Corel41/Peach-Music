import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../data/models/song.dart';
import '../../data/repositories/library_repository.dart';
import '../../services/playback_service.dart';
import '../../widgets/state_views.dart';
import '../search/song_result_tile.dart';
import 'playlist_editor_sheet.dart';

/// Favourited songs with one-tap unfavourite.
class FavouritesView extends ConsumerStatefulWidget {
  const FavouritesView({super.key});

  @override
  ConsumerState<FavouritesView> createState() => _FavouritesViewState();
}

class _FavouritesViewState extends ConsumerState<FavouritesView> {
  bool _loading = true;
  String? _error;
  List<Song> _songs = const [];

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    if (mounted) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final songs = await ref.read(libraryRepositoryProvider).listFavorites(FavoriteType.song);
      if (!mounted) return;
      setState(() {
        _songs = songs;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load your favourites';
        _loading = false;
      });
    }
  }

  Future<void> _remove(Song song) async {
    try {
      await ref.read(libraryRepositoryProvider).toggleFavorite(FavoriteType.song, song.id);
      if (!mounted) return;
      setState(() => _songs = _songs.where((item) => item.id != song.id).toList());
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not update favourites')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const LoadingView();
    if (_error != null) return ErrorStateView(message: _error!, onRetry: _load);
    if (_songs.isEmpty) {
      return const EmptyState(
        icon: Icons.favorite_border_rounded,
        title: 'No favourites yet',
        message: 'Tap the heart on a song to save it here.',
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      color: PeachColors.peachOrange,
      child: ListView.builder(
        padding: const EdgeInsets.symmetric(vertical: 8),
        itemCount: _songs.length,
        itemBuilder: (context, index) {
          final song = _songs[index];
          return SongResultTile(
            song: song,
            onTap: () => ref.read(playbackControllerProvider.notifier).playSong(song),
            onPlay: () => ref.read(playbackControllerProvider.notifier).playSong(song),
            onAddToQueue: () => ref.read(playbackControllerProvider.notifier).addToQueue(song),
            onAddToPlaylist: () => showAddToPlaylistSheet(context, ref, song),
            trailing: IconButton(
              key: Key('unfavorite-${song.id}'),
              tooltip: 'Remove from favourites',
              onPressed: () => _remove(song),
              icon: const Icon(Icons.favorite_rounded, color: PeachColors.peachOrange),
            ),
          );
        },
      ),
    );
  }
}
