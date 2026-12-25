import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/recording_key.dart';
import '../../core/theme.dart';
import '../../data/models/acquisition_job.dart';
import '../../data/models/import_track.dart';
import '../../data/models/song.dart';
import '../../services/playback_service.dart';
import '../../widgets/artwork.dart';
import '../../widgets/state_views.dart';
import '../search/song_result_tile.dart' show SongResultTile;
import '../song/acquisition_progress.dart';
import '../song/song_sheet.dart';
import 'import_controller.dart';

/// Import a public YouTube or YouTube Music playlist. Peach reads the song
/// list, adds songs already in the catalogue to a playlist, and looks up
/// missing songs on Audius so they can be requested. No audio is copied from
/// YouTube.
class ImportScreen extends ConsumerStatefulWidget {
  const ImportScreen({super.key});

  @override
  ConsumerState<ImportScreen> createState() => _ImportScreenState();
}

class _ImportScreenState extends ConsumerState<ImportScreen> {
  final _linkController = TextEditingController();

  @override
  void dispose() {
    _linkController.dispose();
    super.dispose();
  }

  void _play(WidgetRef ref, Song song) {
    ref.read(playbackControllerProvider.notifier).playSong(song);
  }

  Future<void> _manualRequest(BuildContext context, WidgetRef ref, ImportItem item) async {
    final urlController = TextEditingController();
    final url = await showDialog<String>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Use an Audius link'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'Paste the Audius link for "${item.cleanTitle}".',
              style: const TextStyle(color: PeachColors.secondaryText, fontSize: 13),
            ),
            const SizedBox(height: 12),
            TextField(
              key: const Key('import-manual-url'),
              controller: urlController,
              keyboardType: TextInputType.url,
              decoration: const InputDecoration(labelText: 'Audius track link'),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialogContext).pop(), child: const Text('Cancel')),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(urlController.text.trim()),
            child: const Text('Continue'),
          ),
        ],
      ),
    );
    urlController.dispose();
    if (url == null || url.isEmpty || !context.mounted) return;
    final uri = Uri.tryParse(url);
    final host = (uri?.host ?? '').toLowerCase();
    if (uri == null || uri.scheme != 'https' || (host != 'audius.co' && host != 'www.audius.co')) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Use a link from audius.co')),
      );
      return;
    }
    final key = recordingKey(
      title: item.cleanTitle,
      artistName: item.cleanArtist,
      durationMs: item.track.durationMs,
    );
    final discovery = Song(
      id: 'discovery:$key',
      title: item.cleanTitle,
      artistName: item.cleanArtist,
      isPublished: false,
      assetReady: false,
      recordingKey: key,
      durationMs: item.track.durationMs,
    );
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => SongSheet(
        song: discovery,
        recordingKey: key,
        sourceUrl: url,
        sourceMetadata: {
          'title': item.cleanTitle,
          'artist': item.cleanArtist,
          'source': 'youtube-import',
        },
      ),
    );
  }

  Widget _cover(ImportTrack track) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: Image.network(
        track.thumbnailUrl,
        width: 52,
        height: 52,
        fit: BoxFit.cover,
        errorBuilder: (context, error, stackTrace) => const SongArtwork(size: 52),
      ),
    );
  }

  Widget _pill(String text, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color.withAlpha(36),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        text,
        style: TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.w600),
      ),
    );
  }

  Widget _trailing(BuildContext context, WidgetRef ref, int index, ImportItem item, ImportController controller) {
    switch (item.status) {
      case ImportItemStatus.checking:
        return const SizedBox(
          width: 20,
          height: 20,
          child: CircularProgressIndicator(strokeWidth: 2, color: PeachColors.peachOrange),
        );
      case ImportItemStatus.finding:
        return const SizedBox(
          width: 20,
          height: 20,
          child: CircularProgressIndicator(strokeWidth: 2, color: PeachColors.peachOrange),
        );
      case ImportItemStatus.requesting:
        return const SizedBox(
          width: 20,
          height: 20,
          child: CircularProgressIndicator(strokeWidth: 2, color: PeachColors.peachOrange),
        );
      case ImportItemStatus.inCatalogue:
        final song = item.song;
        if (song == null) return _pill('In Peach', PeachColors.success);
        return TextButton.icon(
          key: Key('import-play-$index'),
          onPressed: () => _play(ref, song),
          icon: const Icon(Icons.play_arrow_rounded, size: 18, color: PeachColors.success),
          label: const Text('In Peach', style: TextStyle(color: PeachColors.success)),
        );
      case ImportItemStatus.ready:
        final song = item.song;
        if (song == null) return _pill('Ready', PeachColors.success);
        return TextButton.icon(
          key: Key('import-play-$index'),
          onPressed: () => _play(ref, song),
          icon: const Icon(Icons.play_arrow_rounded, size: 18, color: PeachColors.success),
          label: const Text('Play', style: TextStyle(color: PeachColors.success)),
        );
      case ImportItemStatus.missing:
        return TextButton(
          key: Key('import-find-$index'),
          onPressed: controller.batchRunning ? null : () => controller.findItem(index),
          child: const Text('Find'),
        );
      case ImportItemStatus.canRequest:
        return TextButton(
          key: Key('import-request-$index'),
          onPressed: controller.batchRunning ? null : () => controller.requestItem(index),
          child: const Text('Request'),
        );
      case ImportItemStatus.requested:
        final stage = acquisitionLabelFor(item.jobStatus ?? AcquisitionStatus.pending);
        return Column(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            _pill('Requested', PeachColors.peachOrange),
            const SizedBox(height: 2),
            Text(stage, style: const TextStyle(color: PeachColors.secondaryText, fontSize: 11)),
          ],
        );
      case ImportItemStatus.failed:
        return TextButton(
          key: Key('import-retry-$index'),
          onPressed: controller.batchRunning
              ? null
              : () => item.audius != null
                  ? controller.requestItem(index)
                  : _manualRequest(context, ref, item),
          child: const Text('Try again'),
        );
      case ImportItemStatus.unavailable:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            const Text('Not on Audius', style: TextStyle(color: PeachColors.mutedText, fontSize: 11)),
            TextButton(
              key: Key('import-link-$index'),
              onPressed: () => _manualRequest(context, ref, item),
              child: const Text('Use link'),
            ),
          ],
        );
    }
  }

  Widget _itemTile(BuildContext context, WidgetRef ref, int index, ImportItem item, ImportController controller) {
    final subtitle = [
      item.track.artist.isEmpty ? 'Unknown artist' : item.track.artist,
      if (item.track.durationMs != null) SongResultTile.formatDuration(item.track.durationMs),
    ].join(' • ');
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      child: Row(
        children: [
          _cover(item.track),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  item.track.title,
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
                if (item.error != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(
                      item.error!,
                      style: const TextStyle(color: PeachColors.error, fontSize: 12),
                    ),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          _trailing(context, ref, index, item, controller),
        ],
      ),
    );
  }

  Widget _intro() {
    return const EmptyState(
      icon: Icons.playlist_add_rounded,
      title: 'Import from YouTube',
      message: 'Paste a public YouTube or YouTube Music playlist or video link. '
          'Peach reads the song list. Songs already in Peach can be saved to a playlist. '
          'Missing songs are looked up on Audius and requested for everyone.',
    );
  }

  Widget _header(ImportState state, ImportController controller, bool canRequest) {
    final source = state.source!;
    final kind = source.kind == 'video' ? 'Video' : 'Playlist';
    final pendingCount = state.items.length - state.matchedCount - state.missingCount;
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: PeachColors.secondaryBackground,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            source.title,
            style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 4),
          Text(
            [
              kind,
              '${state.items.length} ${state.items.length == 1 ? 'song' : 'songs'}',
              if (state.matchedCount > 0) '${state.matchedCount} in Peach',
              if (state.missingCount + state.requestableCount > 0)
                '${state.missingCount + state.requestableCount} missing',
            ].join(' • '),
            style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12),
          ),
          if (pendingCount > 0 && state.items.any((item) => item.status == ImportItemStatus.checking))
            const Padding(
              padding: EdgeInsets.only(top: 8),
              child: LinearProgressIndicator(
                color: PeachColors.peachOrange,
                backgroundColor: PeachColors.elevatedSurface,
              ),
            ),
          const SizedBox(height: 12),
          if (state.matchedCount > 0)
            FilledButton.icon(
              key: const Key('import-save-playlist'),
              onPressed: state.saving ? null : () => controller.saveToPlaylist(),
              icon: const Icon(Icons.playlist_add_check_rounded),
              label: Text(
                state.saving
                    ? 'Saving…'
                    : 'Save ${state.matchedCount} ${state.matchedCount == 1 ? 'song' : 'songs'} to a playlist',
              ),
            ),
          if (canRequest && (state.missingCount > 0 || state.requestableCount > 0)) ...[
            const SizedBox(height: 8),
            OutlinedButton.icon(
              key: const Key('import-request-missing'),
              onPressed: state.batchRunning ? null : () => controller.requestAllMissing(),
              icon: const Icon(Icons.travel_explore_rounded),
              label: Text(
                state.batchRunning
                    ? 'Working…'
                    : 'Request ${state.missingCount + state.requestableCount} missing ${state.missingCount + state.requestableCount == 1 ? 'song' : 'songs'}',
              ),
            ),
          ],
          if (!canRequest && (state.missingCount > 0 || state.requestableCount > 0)) ...[
            const SizedBox(height: 8),
            const Text(
              'Adding new tracks is not available right now. You can save the songs already in Peach.',
              style: TextStyle(color: PeachColors.secondaryText, fontSize: 12),
            ),
          ],
          if (state.hasPendingRequests) ...[
            const SizedBox(height: 8),
            OutlinedButton.icon(
              key: const Key('import-refresh'),
              onPressed: () => controller.refreshRequests(),
              icon: const Icon(Icons.refresh_rounded),
              label: const Text('Refresh requests'),
            ),
          ],
          if (state.message != null) ...[
            const SizedBox(height: 10),
            Text(
              state.message!,
              key: const Key('import-message'),
              style: const TextStyle(color: PeachColors.secondaryText, fontSize: 13),
            ),
          ],
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final asyncState = ref.watch(importControllerProvider);
    final state = asyncState.valueOrNull ?? const ImportState();
    final controller = ref.read(importControllerProvider.notifier);
    final canRequest = ref.watch(acquisitionProviderConfiguredProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Import from YouTube'),
        actions: [
          if (state.source != null)
            IconButton(
              key: const Key('import-new-link'),
              tooltip: 'Start over',
              onPressed: () {
                _linkController.clear();
                controller.reset();
              },
              icon: const Icon(Icons.add_link_rounded),
            ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 4),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    key: const Key('import-link'),
                    controller: _linkController,
                    keyboardType: TextInputType.url,
                    textInputAction: TextInputAction.go,
                    decoration: const InputDecoration(
                      hintText: 'YouTube playlist or video link',
                      prefixIcon: Icon(Icons.link_rounded),
                    ),
                    onSubmitted: (value) => controller.importLink(value),
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton(
                  key: const Key('import-submit'),
                  onPressed: state.isLoading ? null : () => controller.importLink(_linkController.text),
                  child: const Text('Import'),
                ),
              ],
            ),
          ),
          if (state.error != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 6, 16, 0),
              child: Text(
                state.error!,
                key: const Key('import-error'),
                style: const TextStyle(color: PeachColors.error, fontSize: 13),
              ),
            ),
          Expanded(
            child: state.isLoading
                ? const LoadingView(label: 'Reading the playlist')
                : state.source == null
                    ? _intro()
                    : ListView(
                        padding: const EdgeInsets.only(bottom: 32),
                        children: [
                          _header(state, controller, canRequest),
                          for (var i = 0; i < state.items.length; i++)
                            _itemTile(context, ref, i, state.items[i], controller),
                        ],
                      ),
          ),
        ],
      ),
    );
  }
}
