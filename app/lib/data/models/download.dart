import 'song.dart';

/// Download row states stored in public.downloads.status.
enum DownloadStatus {
  pending,
  downloading,
  completed,
  failed,
  removed;

  static DownloadStatus fromString(String? value) {
    for (final status in DownloadStatus.values) {
      if (status.name == value) return status;
    }
    return DownloadStatus.pending;
  }
}

/// A row from public.downloads, optionally with the embedded song.
class Download {
  const Download({
    required this.id,
    required this.userId,
    required this.songId,
    this.audioAssetId,
    this.status = DownloadStatus.pending,
    this.localPath,
    this.sizeBytes,
    this.quality,
    this.song,
  });

  final String id;
  final String userId;
  final String songId;
  final String? audioAssetId;
  final DownloadStatus status;
  final String? localPath;
  final int? sizeBytes;
  final String? quality;
  final Song? song;

  bool get isCompleted => status == DownloadStatus.completed && localPath != null && localPath!.isNotEmpty;

  bool get isActive => status == DownloadStatus.pending || status == DownloadStatus.downloading;

  factory Download.fromRow(Map<String, dynamic> row) {
    final songRow = row['songs'];
    return Download(
      id: row['id'] as String,
      userId: row['user_id'] as String,
      songId: row['song_id'] as String,
      audioAssetId: row['audio_asset_id'] as String?,
      status: DownloadStatus.fromString(row['status'] as String?),
      localPath: row['local_path'] as String?,
      sizeBytes: (row['size_bytes'] as num?)?.toInt(),
      quality: row['quality'] as String?,
      song: songRow is Map ? Song.fromRow(Map<String, dynamic>.from(songRow)) : null,
    );
  }

  Download copyWith({
    DownloadStatus? status,
    String? localPath,
    int? sizeBytes,
    String? quality,
    String? audioAssetId,
    Song? song,
  }) {
    return Download(
      id: id,
      userId: userId,
      songId: songId,
      audioAssetId: audioAssetId ?? this.audioAssetId,
      status: status ?? this.status,
      localPath: localPath ?? this.localPath,
      sizeBytes: sizeBytes ?? this.sizeBytes,
      quality: quality ?? this.quality,
      song: song ?? this.song,
    );
  }

  static String formatBytes(int? bytes) {
    if (bytes == null || bytes <= 0) return '0 MB';
    if (bytes >= 1 << 30) return '${(bytes / (1 << 30)).toStringAsFixed(2)} GB';
    return '${(bytes / (1 << 20)).toStringAsFixed(1)} MB';
  }
}
