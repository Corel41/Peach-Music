/// An album row from public.albums.
class Album {
  const Album({
    required this.id,
    required this.title,
    required this.primaryArtistId,
    this.releaseDate,
    this.artworkKey,
  });

  final String id;
  final String title;
  final String primaryArtistId;
  final String? releaseDate;
  final String? artworkKey;

  factory Album.fromRow(Map<String, dynamic> row) {
    return Album(
      id: row['id'] as String,
      title: (row['title'] as String?) ?? 'Untitled',
      primaryArtistId: row['primary_artist_id'] as String,
      releaseDate: row['release_date'] as String?,
      artworkKey: row['artwork_key'] as String?,
    );
  }
}
