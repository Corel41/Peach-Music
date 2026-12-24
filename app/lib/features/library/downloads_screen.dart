import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../data/models/download.dart';
import '../../data/models/song.dart';
import '../../data/repositories/download_repository.dart';
import '../../services/download_service.dart';
import '../../widgets/artwork.dart';
import '../../widgets/state_views.dart';
import '../auth/auth_controller.dart';

/// Downloads stored "On this device", separate from cloud availability.
class DownloadsScreen extends ConsumerStatefulWidget {
  const DownloadsScreen({super.key, this.embedded = false});

  final bool embedded;

  @override
  ConsumerState<DownloadsScreen> createState() => _DownloadsScreenState();
}

class _DownloadsScreenState extends ConsumerState<DownloadsScreen> {
  bool _loading = true;
  String? _error;
  List<Download> _downloads = const [];
  StreamSubscription<void>? _subscription;

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
    try {
      _subscription = ref.read(downloadServiceProvider).changes.listen((_) => _load(silent: true));
    } catch (_) {
      // Live refresh unavailable; pull to refresh still works.
    }
  }

  @override
  void dispose() {
    _subscription?.cancel();
    super.dispose();
  }

  Future<void> _load({bool silent = false}) async {
    if (!silent && mounted) setState(() => _error = null);
    try {
      final userId = ref.read(currentUserIdProvider);
      if (userId == null) {
        if (mounted) {
          setState(() {
            _downloads = const [];
            _loading = false;
          });
        }
        return;
      }
      final rows = await ref.read(downloadRepositoryProvider).listForUser(userId);
      if (!mounted) return;
      setState(() {
        _downloads = rows.where((row) => row.status != DownloadStatus.removed).toList();
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      if (silent) return;
      setState(() {
        _error = 'Could not load your downloads';
        _loading = false;
      });
    }
  }

  Future<void> _start(Song song, {String? quality}) async {
    final service = ref.read(downloadServiceProvider);
    try {
      final result = await service.enqueue(song, quality: quality);
      if (!mounted) return;
      final message = switch (result.status) {
        DownloadStatus.completed => 'Downloaded ${song.title}',
        DownloadStatus.pending => '${song.title} is waiting to download',
        DownloadStatus.failed => 'Could not download ${song.title}',
        DownloadStatus.removed => 'Download cancelled',
        DownloadStatus.downloading => 'Download started',
      };
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
      await _load(silent: true);
    } on DownloadException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error.message)));
      await _load(silent: true);
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not start the download')),
      );
    }
  }

  Future<void> _resume(Download download) async {
    final song = download.song;
    if (song == null) return;
    try {
      await ref.read(downloadServiceProvider).resume(song);
      await _load(silent: true);
    } on DownloadException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error.message)));
      await _load(silent: true);
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not resume the download')),
      );
    }
  }

  Future<void> _confirmClearAll() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Clear downloads?'),
        content: const Text('All downloaded files on this device will be removed.'),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialogContext).pop(false), child: const Text('Cancel')),
          FilledButton(
            key: const Key('downloads-clear-confirm'),
            style: FilledButton.styleFrom(backgroundColor: PeachColors.error, foregroundColor: PeachColors.primaryText),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('Clear all'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    try {
      await ref.read(downloadServiceProvider).clearAll();
      await _load(silent: true);
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not clear downloads')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final body = _buildBody(context);
    if (widget.embedded) return body;
    return Scaffold(
      appBar: AppBar(
        leading: context.canPop()
            ? IconButton(
                tooltip: 'Back',
                icon: const Icon(Icons.arrow_back_rounded),
                onPressed: () => context.pop(),
              )
            : null,
        title: const Text('Downloads'),
      ),
      body: body,
    );
  }

  Widget _buildBody(BuildContext context) {
    if (_loading) return const LoadingView();
    if (_error != null) return ErrorStateView(message: _error!, onRetry: _load);
    final service = ref.read(downloadServiceProvider);
    final completed = _downloads.where((d) => d.isCompleted).toList();
    final totalBytes = completed.fold<int>(0, (sum, d) => sum + (d.sizeBytes ?? 0));

    return RefreshIndicator(
      color: PeachColors.peachOrange,
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
        children: [
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: PeachColors.secondaryBackground,
              borderRadius: BorderRadius.circular(16),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Icon(Icons.smartphone_rounded, color: PeachColors.peachOrange, size: 20),
                    const SizedBox(width: 8),
                    Text(
                      'On this device',
                      style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    const Spacer(),
                    Text(
                      '${completed.length} ${completed.length == 1 ? 'song' : 'songs'} • ${Download.formatBytes(totalBytes)}',
                      style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                const Text(
                  'Download uses the stored source. Only lossless sources offer an original download.',
                  style: TextStyle(color: PeachColors.secondaryText, fontSize: 12),
                ),
              ],
            ),
          ),
          if (_downloads.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Align(
                alignment: Alignment.centerRight,
                child: TextButton.icon(
                  key: const Key('downloads-clear-all'),
                  onPressed: _confirmClearAll,
                  icon: const Icon(Icons.delete_sweep_rounded),
                  label: const Text('Clear all'),
                ),
              ),
            ),
          if (_downloads.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 48),
              child: EmptyState(
                icon: Icons.download_for_offline_outlined,
                title: 'Nothing downloaded yet',
                message: 'Use the song menu and choose Download to keep a song on this device.',
              ),
            )
          else
            for (final download in _downloads) _tile(context, service, download),
        ],
      ),
    );
  }

  Widget _tile(BuildContext context, DownloadService service, Download download) {
    final song = download.song;
    final title = song?.title ?? 'Song';
    final artist = song?.artistName ?? '';
    final progress = service.progressFor(download.songId);
    final paused = service.isPaused(download.songId);
    final downloading = download.status == DownloadStatus.downloading;

    String statusLine;
    switch (download.status) {
      case DownloadStatus.completed:
        statusLine = 'On this device • ${Download.formatBytes(download.sizeBytes)}';
      case DownloadStatus.downloading:
        statusLine = paused ? 'Paused' : 'Downloading ${((progress ?? 0) * 100).round()}%';
      case DownloadStatus.pending:
        statusLine = 'Waiting to download';
      case DownloadStatus.failed:
        statusLine = 'Download failed';
      case DownloadStatus.removed:
        statusLine = 'Removed';
    }

    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(
        children: [
          Row(
            children: [
              SongArtwork(artworkKey: song?.artworkKey, size: 48, radius: 10),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
                    Text(
                      artist.isEmpty ? statusLine : '$artist • $statusLine',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12),
                    ),
                  ],
                ),
              ),
              if (download.status == DownloadStatus.failed && song != null)
                IconButton(
                  key: Key('download-retry-${download.id}'),
                  tooltip: 'Retry',
                  onPressed: () => _start(song, quality: download.quality),
                  icon: const Icon(Icons.refresh_rounded, color: PeachColors.peachOrange),
                )
              else if (download.isActive)
                downloading && !paused
                    ? IconButton(
                        key: Key('download-pause-${download.id}'),
                        tooltip: 'Pause',
                        onPressed: () async {
                          await service.pause(download.songId);
                          await _load(silent: true);
                        },
                        icon: const Icon(Icons.pause_rounded),
                      )
                    : IconButton(
                        key: Key('download-resume-${download.id}'),
                        tooltip: 'Resume',
                        onPressed: () => _resume(download),
                        icon: const Icon(Icons.play_arrow_rounded, color: PeachColors.peachOrange),
                      ),
              if (download.isActive)
                IconButton(
                  key: Key('download-cancel-${download.id}'),
                  tooltip: 'Cancel',
                  onPressed: () async {
                    await service.cancelDownload(download.songId);
                    await _load(silent: true);
                  },
                  icon: const Icon(Icons.close_rounded),
                ),
              if (download.isCompleted)
                IconButton(
                  key: Key('download-delete-${download.id}'),
                  tooltip: 'Delete from device',
                  onPressed: () async {
                    await service.removeDownload(download.id);
                    await _load(silent: true);
                  },
                  icon: const Icon(Icons.delete_outline_rounded),
                ),
            ],
          ),
          if (downloading) ...[
            const SizedBox(height: 6),
            LinearProgressIndicator(
              value: progress,
              minHeight: 3,
              color: PeachColors.peachOrange,
              backgroundColor: PeachColors.elevatedSurface,
            ),
          ],
        ],
      ),
    );
  }
}
