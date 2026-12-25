import 'acquisition_job.dart';
import 'song.dart';

/// One row from my_acquisition_requests: a track the user asked Peach to find.
class MyRequest {
  const MyRequest({
    required this.requestId,
    required this.jobId,
    required this.status,
    required this.title,
    this.artist = '',
    this.recordingKey,
    this.sourceUrl,
    this.errorCode,
    this.songId,
    this.songTitle,
    this.artistName,
    this.artworkKey,
    this.durationMs,
    this.createdAt,
    this.updatedAt,
  });

  final String requestId;
  final String jobId;
  final AcquisitionStatus status;
  final String title;
  final String artist;
  final String? recordingKey;
  final String? sourceUrl;
  final String? errorCode;
  final String? songId;
  final String? songTitle;
  final String? artistName;
  final String? artworkKey;
  final int? durationMs;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  bool get isPlayable => status == AcquisitionStatus.completed && songId != null;

  /// The published song once the job is complete.
  Song? get song {
    final id = songId;
    if (status != AcquisitionStatus.completed || id == null) return null;
    return Song(
      id: id,
      title: songTitle ?? title,
      artistName: artistName ?? artist,
      artworkKey: artworkKey,
      durationMs: durationMs,
      isPublished: true,
      assetReady: true,
    );
  }

  factory MyRequest.fromRow(Map<String, dynamic> row) {
    AcquisitionStatus status;
    try {
      status = AcquisitionStatus.fromString((row['job_status'] ?? 'pending').toString());
    } catch (_) {
      status = AcquisitionStatus.pending;
    }
    DateTime? date(Object? value) => value == null ? null : DateTime.tryParse(value.toString());
    return MyRequest(
      requestId: (row['request_id'] ?? '').toString(),
      jobId: (row['job_id'] ?? '').toString(),
      status: status,
      title: (row['title'] ?? 'Requested track').toString(),
      artist: (row['artist'] ?? '').toString(),
      recordingKey: row['recording_key']?.toString(),
      sourceUrl: row['source_url']?.toString(),
      errorCode: row['error_code']?.toString(),
      songId: row['song_id']?.toString(),
      songTitle: row['song_title']?.toString(),
      artistName: row['artist_name']?.toString(),
      artworkKey: row['artwork_key']?.toString(),
      durationMs: (row['duration_ms'] as num?)?.toInt(),
      createdAt: date(row['created_at']),
      updatedAt: date(row['updated_at']),
    );
  }
}
