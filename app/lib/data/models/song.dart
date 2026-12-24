/// A song in the shared catalogue, as returned by the search RPC or a song row.
class Song {
  const Song({
    required this.id,
    required this.title,
    required this.artistName,
    this.primaryArtistId,
    this.albumId,
    this.albumTitle,
    this.artworkKey,
    this.durationMs,
    this.isPublished = true,
    this.assetReady = true,
    this.recordingKey,
  });

  final String id;
  final String title;
  final String artistName;
  final String? primaryArtistId;
  final String? albumId;
  final String? albumTitle;
  final String? artworkKey;
  final int? durationMs;
  final bool isPublished;
  final bool assetReady;
  final String? recordingKey;

  bool get isPlayable => isPublished && assetReady;

  Duration? get duration => durationMs == null ? null : Duration(milliseconds: durationMs!);

  /// Maps snake_case RPC columns (search_catalogue) and PostgREST song rows
  /// (with an embedded artists(name) relation).
  factory Song.fromRow(Map<String, dynamic> row) {
    final artists = row['artists'];
    final nestedArtistName = artists is Map ? artists['name'] as String? : null;
    return Song(
      id: (row['song_id'] ?? row['id']) as String,
      title: (row['title'] as String?) ?? 'Untitled',
      artistName: (row['artist_name'] as String?) ?? nestedArtistName ?? 'Unknown Artist',
      primaryArtistId: (row['primary_artist_id'] ?? row['artist_id']) as String?,
      albumId: row['album_id'] as String?,
      albumTitle: row['album_title'] as String?,
      artworkKey: row['artwork_key'] as String?,
      durationMs: (row['duration_ms'] as num?)?.toInt(),
      isPublished: (row['is_published'] as bool?) ?? true,
      assetReady: (row['asset_ready'] as bool?) ?? true,
      recordingKey: row['recording_key'] as String?,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'title': title,
        'artist_name': artistName,
        'primary_artist_id': primaryArtistId,
        'album_id': albumId,
        'album_title': albumTitle,
        'artwork_key': artworkKey,
        'duration_ms': durationMs,
        'is_published': isPublished,
        'asset_ready': assetReady,
        'recording_key': recordingKey,
      };

  factory Song.fromJson(Map<String, dynamic> json) => Song.fromRow(json);

  Song copyWith({
    String? id,
    String? title,
    String? artistName,
    String? primaryArtistId,
    String? albumId,
    String? albumTitle,
    String? artworkKey,
    int? durationMs,
    bool? isPublished,
    bool? assetReady,
    String? recordingKey,
  }) {
    return Song(
      id: id ?? this.id,
      title: title ?? this.title,
      artistName: artistName ?? this.artistName,
      primaryArtistId: primaryArtistId ?? this.primaryArtistId,
      albumId: albumId ?? this.albumId,
      albumTitle: albumTitle ?? this.albumTitle,
      artworkKey: artworkKey ?? this.artworkKey,
      durationMs: durationMs ?? this.durationMs,
      isPublished: isPublished ?? this.isPublished,
      assetReady: assetReady ?? this.assetReady,
      recordingKey: recordingKey ?? this.recordingKey,
    );
  }

  @override
  bool operator ==(Object other) => other is Song && other.id == id;

  @override
  int get hashCode => id.hashCode;
}
