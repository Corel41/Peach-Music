import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../data/models/acquisition_job.dart';
import '../../data/models/song.dart';
import '../../data/repositories/acquisition_repository.dart';
import '../../services/playback_service.dart';
import '../../widgets/artwork.dart';
import '../search/song_result_tile.dart';
import 'acquisition_progress.dart';

/// Bottom sheet for one song. Playable catalogue songs play right away.
/// Discovery results not in the catalogue show "Not in the catalogue yet" and
/// request an acquisition with the shared recording key.
class SongSheet extends ConsumerStatefulWidget {
  const SongSheet({
    super.key,
    required this.song,
    this.recordingKey,
    this.sourceUrl,
    this.sourceMetadata = const {},
  });

  final Song song;
  final String? recordingKey;
  final String? sourceUrl;
  final Map<String, dynamic> sourceMetadata;

  @override
  ConsumerState<SongSheet> createState() => _SongSheetState();
}

class _SongSheetState extends ConsumerState<SongSheet> {
  bool _requesting = false;
  String? _error;
  String? _jobId;
  AcquisitionStatus _jobStatus = AcquisitionStatus.pending;

  bool get _isCataloguePlayable => widget.song.isPlayable && widget.recordingKey == null;

  Future<void> _play() async {
    await ref.read(playbackControllerProvider.notifier).playSong(widget.song);
    if (mounted) Navigator.of(context).maybePop();
  }

  Future<void> _request() async {
    final key = widget.recordingKey;
    final url = widget.sourceUrl;
    if (key == null || key.isEmpty || url == null || url.isEmpty) {
      setState(() => _error = 'This track has no audio source yet.');
      return;
    }
    setState(() {
      _requesting = true;
      _error = null;
      _jobId = null;
    });
    try {
      final result = await ref.read(acquisitionRepositoryProvider).request(
            recordingKey: key,
            sourceUrl: url,
            sourceMetadata: widget.sourceMetadata,
          );
      if (!mounted) return;
      if (result.songId != null) {
        await ref.read(playbackControllerProvider.notifier).playSong(
              widget.song.copyWith(
                id: result.songId,
                isPublished: true,
                assetReady: true,
              ),
            );
        if (mounted) Navigator.of(context).maybePop();
        return;
      }
      setState(() {
        _requesting = false;
        _jobId = result.jobId;
        _jobStatus = result.status;
      });
    } on AcquisitionException catch (error) {
      if (mounted) {
        setState(() {
          _requesting = false;
          _error = error.message;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _requesting = false;
          _error = 'Could not request this track. Try again.';
        });
      }
    }
  }

  Future<void> _onCompleted(String songId) async {
    await ref.read(playbackControllerProvider.notifier).playSong(
          widget.song.copyWith(id: songId, isPublished: true, assetReady: true),
        );
    if (mounted) Navigator.of(context).maybePop();
  }

  @override
  Widget build(BuildContext context) {
    final configured = ref.watch(acquisitionProviderConfiguredProvider);
    final song = widget.song;
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(20, 8, 20, 20 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                SongArtwork(artworkKey: song.artworkKey, size: 72, radius: 16),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        song.title,
                        style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 4),
                      Text(song.artistName, style: const TextStyle(color: PeachColors.secondaryText)),
                      if (song.albumTitle != null && song.albumTitle!.isNotEmpty)
                        Text(
                          '${song.albumTitle} • ${SongResultTile.formatDuration(song.durationMs)}',
                          style: const TextStyle(color: PeachColors.mutedText, fontSize: 12),
                        ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 20),
            if (_isCataloguePlayable)
              FilledButton.icon(
                key: const Key('song-play'),
                onPressed: _play,
                icon: const Icon(Icons.play_arrow_rounded),
                label: const Text('Play'),
              )
            else ...[
              Text(
                'Not in the catalogue yet',
                key: const Key('song-not-in-catalogue'),
                style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 6),
              const Text(
                'Peach Music can look for this track and add it for everyone.',
                style: TextStyle(color: PeachColors.secondaryText, fontSize: 13),
              ),
              const SizedBox(height: 16),
              if (_jobId != null)
                AcquisitionProgress(
                  jobId: _jobId!,
                  initialStatus: _jobStatus,
                  onCompleted: _onCompleted,
                  onRetry: _request,
                )
              else if (_requesting)
                const Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2, color: PeachColors.peachOrange),
                    ),
                    SizedBox(width: 12),
                    Text('Finding music', style: TextStyle(fontWeight: FontWeight.w600)),
                  ],
                )
              else ...[
                FilledButton.icon(
                  key: const Key('song-find'),
                  onPressed: configured ? _request : null,
                  icon: const Icon(Icons.travel_explore_rounded),
                  label: const Text('Find this track'),
                ),
                if (!configured) ...[
                  const SizedBox(height: 8),
                  const Text(
                    'Adding new tracks is not available right now.',
                    key: Key('song-acquisition-disabled-reason'),
                    style: TextStyle(color: PeachColors.secondaryText, fontSize: 12),
                  ),
                ],
                if (_error != null) ...[
                  const SizedBox(height: 10),
                  Text(_error!, style: const TextStyle(color: PeachColors.error, fontSize: 13)),
                ],
              ],
            ],
          ],
        ),
      ),
    );
  }
}
