import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/config.dart';
import '../../core/theme.dart';
import '../../data/models/acquisition_job.dart';
import '../../data/repositories/acquisition_repository.dart';

/// True when the deployment has an enabled acquisition provider (build-time
/// ACQUISITION_PROVIDER). Overridable in tests.
final acquisitionProviderConfiguredProvider = Provider<bool>(
  (ref) => AppConfig.hasAcquisitionProvider,
);

/// Human label for each of the ten spec states.
String acquisitionLabelFor(AcquisitionStatus status) {
  switch (status) {
    case AcquisitionStatus.pending:
    case AcquisitionStatus.submitted:
      return 'Finding music';
    case AcquisitionStatus.acquiring:
    case AcquisitionStatus.received:
    case AcquisitionStatus.validating:
    case AcquisitionStatus.processing:
      return 'Preparing audio';
    case AcquisitionStatus.uploading:
    case AcquisitionStatus.registering:
      return 'Adding to library';
    case AcquisitionStatus.completed:
      return 'Ready to play';
    case AcquisitionStatus.failed:
      return 'Could not get this track';
  }
}

/// Live progress for one acquisition job. Watches the job row through Realtime
/// and calls [onCompleted] with the new song id when the job finishes.
class AcquisitionProgress extends ConsumerStatefulWidget {
  const AcquisitionProgress({
    super.key,
    required this.jobId,
    required this.initialStatus,
    required this.onCompleted,
    this.onRetry,
  });

  final String jobId;
  final AcquisitionStatus initialStatus;
  final void Function(String songId) onCompleted;
  final VoidCallback? onRetry;

  @override
  ConsumerState<AcquisitionProgress> createState() => _AcquisitionProgressState();
}

class _AcquisitionProgressState extends ConsumerState<AcquisitionProgress> {
  StreamSubscription<AcquisitionJob>? _subscription;
  late AcquisitionStatus _status;
  String? _errorDetail;
  bool _streamError = false;
  bool _completedSent = false;

  @override
  void initState() {
    super.initState();
    _status = widget.initialStatus;
    _listen();
  }

  void _listen() {
    _subscription?.cancel();
    _streamError = false;
    try {
      _subscription = ref.read(acquisitionRepositoryProvider).watchJob(widget.jobId).listen(
        _onJob,
        onError: (Object error, StackTrace stack) {
          if (mounted) setState(() => _streamError = true);
        },
      );
    } catch (_) {
      _streamError = true;
    }
  }

  void _onJob(AcquisitionJob job) {
    if (!mounted) return;
    setState(() {
      _status = job.status;
      _errorDetail = job.errorDetail;
      _streamError = false;
    });
    final songId = job.songId;
    if (job.status == AcquisitionStatus.completed && songId != null && !_completedSent) {
      _completedSent = true;
      widget.onCompleted(songId);
    }
  }

  @override
  void dispose() {
    _subscription?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final label = acquisitionLabelFor(_status);
    final failed = _status == AcquisitionStatus.failed;
    final completed = _status == AcquisitionStatus.completed;
    return Container(
      key: const Key('acquisition-progress'),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: PeachColors.elevatedSurface,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              if (completed)
                const Icon(Icons.check_circle_rounded, color: PeachColors.success)
              else if (failed)
                const Icon(Icons.error_outline_rounded, color: PeachColors.error)
              else
                const SizedBox(
                  width: 18,
                  height: 18,
                  child: CircularProgressIndicator(strokeWidth: 2, color: PeachColors.peachOrange),
                ),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  label,
                  key: const Key('acquisition-label'),
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
            ],
          ),
          if (!failed && !completed) ...[
            const SizedBox(height: 12),
            const LinearProgressIndicator(
              color: PeachColors.peachOrange,
              backgroundColor: PeachColors.secondaryBackground,
            ),
          ],
          if (failed) ...[
            const SizedBox(height: 8),
            Text(
              _errorDetail == null || _errorDetail!.isEmpty
                  ? 'The track could not be added. You can try again.'
                  : 'The track could not be added. You can try again.',
              style: const TextStyle(color: PeachColors.secondaryText, fontSize: 13),
            ),
            if (widget.onRetry != null) ...[
              const SizedBox(height: 12),
              OutlinedButton(
                key: const Key('acquisition-retry'),
                onPressed: widget.onRetry,
                child: const Text('Retry'),
              ),
            ],
          ],
          if (_streamError && !failed && !completed) ...[
            const SizedBox(height: 8),
            const Text(
              'Live updates are offline. Pull back later to check progress.',
              style: TextStyle(color: PeachColors.secondaryText, fontSize: 12),
            ),
          ],
        ],
      ),
    );
  }
}
