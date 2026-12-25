/// One song read from a public YouTube or YouTube Music link.
class ImportTrack {
  const ImportTrack({
    required this.videoId,
    required this.title,
    required this.artist,
    this.durationMs,
  });

  final String videoId;
  final String title;
  final String artist;
  final int? durationMs;

  String get thumbnailUrl => 'https://i.ytimg.com/vi/$videoId/mqdefault.jpg';

  factory ImportTrack.fromJson(Map<String, dynamic> json) {
    return ImportTrack(
      videoId: (json['video_id'] ?? '').toString(),
      title: (json['title'] ?? 'Untitled').toString(),
      artist: (json['artist'] ?? '').toString(),
      durationMs: (json['duration_ms'] as num?)?.toInt(),
    );
  }
}

/// The song list returned by the import-playlist function.
class ImportPlaylist {
  const ImportPlaylist({
    required this.kind,
    required this.id,
    required this.title,
    required this.tracks,
  });

  final String kind;
  final String id;
  final String title;
  final List<ImportTrack> tracks;

  factory ImportPlaylist.fromJson(Map<String, dynamic> json) {
    final source = json['source'];
    final sourceMap = source is Map ? Map<String, dynamic>.from(source) : const <String, dynamic>{};
    final rawTracks = json['tracks'];
    return ImportPlaylist(
      kind: (sourceMap['kind'] ?? 'playlist').toString(),
      id: (sourceMap['id'] ?? '').toString(),
      title: (sourceMap['title'] ?? 'YouTube playlist').toString(),
      tracks: rawTracks is List
          ? rawTracks
              .whereType<Map>()
              .map((row) => ImportTrack.fromJson(Map<String, dynamic>.from(row)))
              .where((track) => track.videoId.isNotEmpty)
              .toList()
          : const [],
    );
  }
}

/// A public, downloadable Audius track found for a song.
class AudiusMatch {
  const AudiusMatch({
    required this.audiusId,
    required this.sourceUrl,
    required this.title,
    required this.artist,
    this.durationMs,
    this.artworkUrl,
  });

  final String audiusId;
  final String sourceUrl;
  final String title;
  final String artist;
  final int? durationMs;
  final String? artworkUrl;

  factory AudiusMatch.fromJson(Map<String, dynamic> json) {
    return AudiusMatch(
      audiusId: (json['audius_id'] ?? '').toString(),
      sourceUrl: (json['source_url'] ?? '').toString(),
      title: (json['title'] ?? '').toString(),
      artist: (json['artist'] ?? '').toString(),
      durationMs: (json['duration_ms'] as num?)?.toInt(),
      artworkUrl: json['artwork_url']?.toString(),
    );
  }
}
