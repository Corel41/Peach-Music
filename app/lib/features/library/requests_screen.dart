import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../data/models/acquisition_job.dart';
import '../../data/models/acquisition_request.dart';
import '../../data/repositories/acquisition_repository.dart';
import '../../services/playback_service.dart';
import '../../widgets/state_views.dart';
import '../song/acquisition_progress.dart';

String _formatDay(DateTime? date) {
  if (date == null) return '';
  final local = date.toLocal();
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final day = DateTime(local.year, local.month, local.day);
  final diff = today.difference(day).inDays;
  if (diff == 0) return 'Today';
  if (diff == 1) return 'Yesterday';
  return '${local.day}/${local.month}/${local.year}';
}

/// Tracks the user asked Peach to find, with live job state. Ready songs can
/// play at once; failed jobs can be tried again.
class RequestsScreen extends ConsumerStatefulWidget {
  const RequestsScreen({super.key});

  @override
  ConsumerState<RequestsScreen> createState() => _RequestsScreenState();
}

class _RequestsScreenState extends ConsumerState<RequestsScreen> {
  bool _loading = true;
  String? _error;
  List<MyRequest> _requests = const [];
  final Set<String> _retrying = <String>{};
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
    _timer = Timer.periodic(const Duration(seconds: 8), (_) {
      if (mounted && !_loading) _refresh();
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    if (mounted) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    await _refresh(showError: true);
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _refresh({bool showError = false}) async {
    try {
      final rows = await ref.read(acquisitionRepositoryProvider).myRequests(limit: 100);
      if (!mounted) return;
      setState(() {
        _requests = rows;
        _error = null;
      });
    } catch (_) {
      if (!mounted) return;
      if (showError) setState(() => _error = 'Could not load your requests. Check your connection and try again.');
    }
  }

  Future<void> _retry(MyRequest request) async {
    final key = request.recordingKey;
    final url = request.sourceUrl;
    if (key == null || key.isEmpty || url == null || url.isEmpty) return;
    setState(() => _retrying.add(request.jobId));
    try {
      await ref.read(acquisitionRepositoryProvider).request(
            recordingKey: key,
            sourceUrl: url,
            sourceMetadata: {
              'title': request.title,
              'artist': request.artist,
              'source': 'retry',
            },
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Trying again')),
      );
      await _refresh();
    } on AcquisitionException catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error.message)));
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not request this track again')),
      );
    } finally {
      if (mounted) setState(() => _retrying.remove(request.jobId));
    }
  }

  Future<void> _play(MyRequest request) async {
    final song = request.song;
    if (song == null) return;
    await ref.read(playbackControllerProvider.notifier).playSong(song);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Playing ${song.title}')),
    );
  }

  Widget _tile(MyRequest request) {
    final failed = request.status == AcquisitionStatus.failed;
    final ready = request.isPlayable;
    final retrying = _retrying.contains(request.jobId);
    final status = acquisitionLabelFor(request.status);
    final subtitle = [
      if (request.artist.isNotEmpty) request.artist,
      _formatDay(request.createdAt),
    ].where((part) => part.isNotEmpty).join(' • ');
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      child: Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: PeachColors.secondaryBackground,
          borderRadius: BorderRadius.circular(16),
        ),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: PeachColors.elevatedSurface,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(
                ready
                    ? Icons.check_circle_rounded
                    : failed
                        ? Icons.error_outline_rounded
                        : Icons.downloading_rounded,
                color: ready
                    ? PeachColors.success
                    : failed
                        ? PeachColors.error
                        : PeachColors.peachOrange,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    request.songTitle ?? request.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontWeight: FontWeight.w600),
                  ),
                  if (subtitle.isNotEmpty) ...[
                    const SizedBox(height: 2),
                    Text(
                      subtitle,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12),
                    ),
                  ],
                  const SizedBox(height: 4),
                  Text(
                    status,
                    key: Key('request-status-${request.jobId}'),
                    style: TextStyle(
                      color: ready
                          ? PeachColors.success
                          : failed
                              ? PeachColors.error
                              : PeachColors.peachOrange,
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  if (failed && request.errorCode != null && request.errorCode!.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: Text(
                        request.errorCode!,
                        style: const TextStyle(color: PeachColors.mutedText, fontSize: 11),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            if (ready)
              TextButton(
                key: Key('request-play-${request.jobId}'),
                onPressed: () => _play(request),
                child: const Text('Play'),
              )
            else if (failed && (request.recordingKey ?? '').isNotEmpty && (request.sourceUrl ?? '').isNotEmpty)
              TextButton(
                key: Key('request-retry-${request.jobId}'),
                onPressed: retrying ? null : () => _retry(request),
                child: Text(retrying ? 'Trying…' : 'Try again'),
              )
            else if (!failed)
              const SizedBox(
                width: 18,
                height: 18,
                child: CircularProgressIndicator(strokeWidth: 2, color: PeachColors.peachOrange),
              ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('My requests'),
        actions: [
          IconButton(
            key: const Key('requests-refresh'),
            tooltip: 'Refresh',
            onPressed: _load,
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: _loading
          ? const LoadingView()
          : _error != null
              ? ErrorStateView(message: _error!, onRetry: _load)
              : _requests.isEmpty
                  ? const EmptyState(
                      icon: Icons.pending_actions_rounded,
                      title: 'No requests yet',
                      message: 'Search for a song that is not in Peach, or import a YouTube playlist. '
                          'Tracks you ask Peach to find will show here.',
                    )
                  : RefreshIndicator(
                      color: PeachColors.peachOrange,
                      onRefresh: _refresh,
                      child: ListView(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        children: [for (final request in _requests) _tile(request)],
                      ),
                    ),
    );
  }
}
