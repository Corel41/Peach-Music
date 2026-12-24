import 'song.dart';

/// One entry of the playback queue, including the local file when offline.
class QueueItem {
  const QueueItem({required this.song, this.localPath});

  final Song song;
  final String? localPath;

  bool get isLocal => localPath != null && localPath!.isNotEmpty;

  factory QueueItem.fromJson(Map<String, dynamic> json) => QueueItem(
        song: Song.fromJson(Map<String, dynamic>.from((json['song'] as Map?) ?? const {})),
        localPath: json['local_path'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'song': song.toJson(),
        'local_path': localPath,
      };
}

/// Saved queue state for restoring playback after the app restarts.
class QueueSnapshot {
  const QueueSnapshot({required this.items, required this.index, required this.positionMs});

  final List<QueueItem> items;
  final int index;
  final int positionMs;
}
