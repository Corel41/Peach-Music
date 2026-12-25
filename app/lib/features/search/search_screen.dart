import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/recording_key.dart';
import '../../core/theme.dart';
import '../../data/models/song.dart';
import '../../services/download_service.dart';
import '../../services/playback_service.dart';
import '../../widgets/state_views.dart';
import '../library/playlist_editor_sheet.dart';
import '../song/song_sheet.dart';
import 'search_controller.dart';
import 'song_result_tile.dart';

class SearchScreen extends ConsumerStatefulWidget {
  const SearchScreen({super.key});

  @override
  ConsumerState<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends ConsumerState<SearchScreen> {
  final _queryController = TextEditingController();
  final _scrollController = ScrollController();

  @override
  void dispose() {
    _queryController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  void _play(Song song) {
    ref.read(playbackControllerProvider.notifier).playSong(song);
  }

  void _addToQueue(Song song) {
    ref.read(playbackControllerProvider.notifier).addToQueue(song);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Added ${song.title} to the queue')));
  }

  Future<void> _download(Song song) async {
    try {
      await ref.read(downloadServiceProvider).enqueue(song);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Downloading ${song.title}')));
    } on DownloadException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error.message)));
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not start the download')),
      );
    }
  }

  void _openSong(Song song) {
    if (song.isPlayable) {
      _play(song);
      return;
    }
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => SongSheet(song: song),
    );
  }

  Future<void> _openRequestDialog() async {
    final title = TextEditingController();
    final artist = TextEditingController();
    final sourceUrl = TextEditingController();
    final submitted = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Request a track'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: title, decoration: const InputDecoration(labelText: 'Song title')),
            const SizedBox(height: 8),
            TextField(controller: artist, decoration: const InputDecoration(labelText: 'Artist')),
            const SizedBox(height: 8),
            TextField(
              controller: sourceUrl,
              keyboardType: TextInputType.url,
              decoration: const InputDecoration(labelText: 'Source URL (Audius)'),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialogContext).pop(false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(dialogContext).pop(true), child: const Text('Continue')),
        ],
      ),
    );
    if (submitted != true || !mounted) return;
    final trackTitle = title.text.trim();
    final artistName = artist.text.trim();
    final url = sourceUrl.text.trim();
    if (trackTitle.isEmpty || artistName.isEmpty || url.isEmpty) return;
    final key = recordingKey(title: trackTitle, artistName: artistName);
    final discovery = Song(
      id: 'discovery:$key',
      title: trackTitle,
      artistName: artistName,
      isPublished: false,
      assetReady: false,
      recordingKey: key,
    );
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => SongSheet(
        song: discovery,
        recordingKey: key,
        sourceUrl: url,
        sourceMetadata: {'title': trackTitle, 'artist': artistName},
      ),
    );
    title.dispose();
    artist.dispose();
    sourceUrl.dispose();
  }

  Widget _historyList(List<String> history) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        Row(
          children: [
            Expanded(
              child: Text('Recent searches', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
            ),
            TextButton(
              key: const Key('search-clear-history'),
              onPressed: () => ref.read(searchControllerProvider.notifier).clearHistory(),
              child: const Text('Clear'),
            ),
          ],
        ),
        ...history.map(
          (query) => ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.history_rounded, color: PeachColors.secondaryText),
            title: Text(query),
            onTap: () {
              _queryController.text = query;
              ref.read(searchControllerProvider.notifier).selectHistory(query);
            },
          ),
        ),
      ],
    );
  }

  Widget _recentlyAdded(List<Song> songs) {
    if (songs.isEmpty) {
      return const EmptyState(
        icon: Icons.search_rounded,
        title: 'Find music',
        message: 'Search the shared catalogue by song or artist.',
      );
    }
    return ListView(
      padding: const EdgeInsets.only(bottom: 24),
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 6),
          child: Text('Recently added', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
        ),
        ...songs.map((song) => _tile(song)),
      ],
    );
  }

  Widget _tile(Song song) {
    return SongResultTile(
      song: song,
      onTap: () => _openSong(song),
      onPlay: song.isPlayable ? () => _play(song) : null,
      onAddToQueue: song.isPlayable ? () => _addToQueue(song) : null,
      onAddToPlaylist: song.isPlayable ? () => showAddToPlaylistSheet(context, ref, song) : null,
      onDownload: song.isPlayable ? () => _download(song) : null,
      onShare: () => Share.share('${song.title} by ${song.artistName} on Peach Music'),
    );
  }

  @override
  Widget build(BuildContext context) {
    final asyncState = ref.watch(searchControllerProvider);
    final state = asyncState.valueOrNull;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Search'),
        actions: [
          IconButton(
            key: const Key('search-import-youtube'),
            tooltip: 'Import from YouTube',
            onPressed: () => context.push('/import'),
            icon: const Icon(Icons.playlist_add_rounded),
          ),
          IconButton(
            key: const Key('search-request-track'),
            tooltip: 'Request a track',
            onPressed: _openRequestDialog,
            icon: const Icon(Icons.add_circle_outline_rounded),
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
            child: TextField(
              key: const Key('search-field'),
              controller: _queryController,
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                hintText: 'Songs, artists',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: (state?.query.isNotEmpty ?? false)
                    ? IconButton(
                        tooltip: 'Clear search',
                        icon: const Icon(Icons.close_rounded),
                        onPressed: () {
                          _queryController.clear();
                          ref.read(searchControllerProvider.notifier).clear();
                        },
                      )
                    : null,
              ),
              onChanged: (value) => ref.read(searchControllerProvider.notifier).search(value),
            ),
          ),
          Expanded(
            child: asyncState.when(
              loading: () => const LoadingView(),
              error: (error, stack) => ErrorStateView(
                message: 'Search is not available right now.',
                onRetry: () => ref.invalidate(searchControllerProvider),
              ),
              data: (data) {
                if (data.isLoading) return const LoadingView(label: 'Searching');
                if (data.hasSearched) {
                  if (data.error != null) {
                    return ErrorStateView(
                      message: data.error!,
                      onRetry: () => ref.read(searchControllerProvider.notifier).retry(),
                    );
                  }
                  if (data.results.isEmpty) {
                    return const EmptyState(
                      icon: Icons.search_off_rounded,
                      title: 'No songs found',
                      message: 'Try another title or artist.',
                    );
                  }
                  return ListView.builder(
                    controller: _scrollController,
                    padding: const EdgeInsets.only(bottom: 24),
                    itemCount: data.results.length,
                    itemBuilder: (context, index) => _tile(data.results[index]),
                  );
                }
                if (data.history.isNotEmpty) return _historyList(data.history);
                return _recentlyAdded(data.recentlyAdded);
              },
            ),
          ),
        ],
      ),
    );
  }
}
