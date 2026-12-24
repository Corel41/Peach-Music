/// The ten acquisition job states from the spec, matching the SQL check constraint.
enum AcquisitionStatus {
  pending,
  submitted,
  acquiring,
  received,
  validating,
  processing,
  uploading,
  registering,
  completed,
  failed;

  /// Parses a job status string. Unknown values throw [ArgumentError].
  static AcquisitionStatus fromString(String value) {
    for (final status in AcquisitionStatus.values) {
      if (status.name == value) return status;
    }
    throw ArgumentError.value(value, 'value', 'Unknown acquisition status');
  }

  bool get isTerminal => this == AcquisitionStatus.completed || this == AcquisitionStatus.failed;

  bool get isFailed => this == AcquisitionStatus.failed;
}

/// A row from public.acquisition_jobs.
class AcquisitionJob {
  const AcquisitionJob({
    required this.id,
    required this.status,
    this.recordingKey,
    this.providerSlug,
    this.progressStage,
    this.errorCode,
    this.errorDetail,
    this.songId,
    this.retryCount = 0,
    this.maxRetries = 3,
    this.updatedAt,
  });

  final String id;
  final AcquisitionStatus status;
  final String? recordingKey;
  final String? providerSlug;

  /// Last completed worker stage from job.metadata.progress.
  final String? progressStage;
  final String? errorCode;
  final String? errorDetail;
  final String? songId;
  final int retryCount;
  final int maxRetries;
  final DateTime? updatedAt;

  bool get isTerminal => status.isTerminal;

  bool get isFailed => status.isFailed;

  bool get canRetry => isFailed && retryCount < maxRetries;

  factory AcquisitionJob.fromRow(Map<String, dynamic> row) {
    final metadata = row['metadata'];
    final progress = metadata is Map ? metadata['progress'] as String? : null;
    return AcquisitionJob(
      id: row['id'] as String,
      status: AcquisitionStatus.fromString((row['status'] as String?) ?? 'pending'),
      recordingKey: row['recording_key'] as String?,
      providerSlug: row['provider_slug'] as String?,
      progressStage: progress,
      errorCode: row['error_code'] as String?,
      errorDetail: row['error_detail'] as String?,
      songId: row['song_id'] as String?,
      retryCount: (row['retry_count'] as num?)?.toInt() ?? 0,
      maxRetries: (row['max_retries'] as num?)?.toInt() ?? 3,
      updatedAt: row['updated_at'] == null ? null : DateTime.tryParse(row['updated_at'].toString()),
    );
  }
}
