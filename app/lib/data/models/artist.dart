/// An artist row from public.artists.
class Artist {
  const Artist({
    required this.id,
    required this.name,
    this.imageKey,
    this.externalIds = const {},
  });

  final String id;
  final String name;
  final String? imageKey;
  final Map<String, dynamic> externalIds;

  factory Artist.fromRow(Map<String, dynamic> row) {
    final ids = row['external_ids'];
    return Artist(
      id: row['id'] as String,
      name: (row['name'] as String?) ?? 'Unknown Artist',
      imageKey: row['image_key'] as String?,
      externalIds: ids is Map ? Map<String, dynamic>.from(ids) : const {},
    );
  }
}
