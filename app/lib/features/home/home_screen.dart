import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../data/models/song.dart';
import '../../data/repositories/library_repository.dart';
import '../../services/playback_service.dart';
import '../../widgets/section_header.dart';
import '../../widgets/state_views.dart';
import '../library/playlist_screen.dart';
import '../search/song_result_tile.dart';
import 'home_controller.dart';

/// Home built from real rows: continue listening, because you listened to,
/// recently added, your playlists and new for you. Empty sections are hidden.
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  void _playAll(WidgetRef ref, List<Song> songs) {
    if (songs.isEmpty) return;
    ref.read(playbackControllerProvider.notifier).setQueue(songs, 0);
  }

  Widget _songTile(BuildContext context, WidgetRef ref, Song song) {
    return SongResultTile(
      song: song,
      onTap: () => ref.read(playbackControllerProvider.notifier).playSong(song),
      onPlay: () => ref.read(playbackControllerProvider.notifier).playSong(song),
      onAddToQueue: () => ref.read(playbackControllerProvider.notifier).addToQueue(song),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asyncState = ref.watch(homeControllerProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Peach Music'),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            onPressed: () => ref.invalidate(homeControllerProvider),
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: asyncState.when(
        loading: () => const LoadingView(),
        error: (error, stack) => ErrorStateView(
          message: 'Home is not available right now.',
          onRetry: () => ref.invalidate(homeControllerProvider),
        ),
        data: (state) => RefreshIndicator(
          color: PeachColors.peachOrange,
          onRefresh: () async => ref.invalidate(homeControllerProvider),
          child: ListView(
            padding: const EdgeInsets.only(bottom: 32),
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      state.greeting,
                      key: const Key('home-greeting'),
                      style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 2),
                    const Text(
                      'What do you want to hear today?',
                      style: TextStyle(color: PeachColors.secondaryText),
                    ),
                  ],
                ),
              ),
              if (!state.hasSections)
                const Padding(
                  padding: EdgeInsets.only(top: 48),
                  child: EmptyState(
                    icon: Icons.music_note_outlined,
                    title: 'The catalogue is quiet',
                    message: 'Search for a song to add it to the shared catalogue.',
                  ),
                ),
              if (state.continueListening.isNotEmpty) ...[
                SectionHeader(
                  title: 'Continue listening',
                  onPlay: () => _playAll(ref, state.continueListening),
                ),
                for (final song in state.continueListening) _songTile(context, ref, song),
              ],
              if (state.becauseYouListenedTo != null && state.becauseYouListenedTo!.songs.isNotEmpty) ...[
                SectionHeader(
                  title: 'Because you listened to ${state.becauseYouListenedTo!.artistName}',
                  onPlay: () => _playAll(ref, state.becauseYouListenedTo!.songs),
                ),
                for (final song in state.becauseYouListenedTo!.songs) _songTile(context, ref, song),
              ],
              if (state.recentlyAdded.isNotEmpty) ...[
                SectionHeader(
                  title: 'Recently added',
                  onPlay: () => _playAll(ref, state.recentlyAdded),
                ),
                for (final song in state.recentlyAdded) _songTile(context, ref, song),
              ],
              if (state.yourPlaylists.isNotEmpty) ...[
                const SectionHeader(title: 'Your playlists'),
                for (final playlist in state.yourPlaylists)
                  ListTile(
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
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(builder: (_) => PlaylistScreen(playlistId: playlist.id)),
                    ),
                  ),
              ],
              if (state.newForYou.isNotEmpty) ...[
                SectionHeader(
                  title: 'New for you',
                  onPlay: () => _playAll(ref, state.newForYou),
                ),
                for (final song in state.newForYou) _songTile(context, ref, song),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
