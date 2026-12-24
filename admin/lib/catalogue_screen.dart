import 'package:flutter/material.dart';

import 'admin_repository.dart';

/// Catalogue search with song detail, asset list and duplicate candidates.
class CatalogueScreen extends StatefulWidget {
  const CatalogueScreen({super.key, required this.repository});

  final AdminRepository repository;

  @override
  State<CatalogueScreen> createState() => _CatalogueScreenState();
}

class _CatalogueScreenState extends State<CatalogueScreen> {
  final _query = TextEditingController();
  int _page = 0;
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _songs = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final songs = await widget.repository.songs(page: _page, query: _query.text);
      if (!mounted) return;
      setState(() {
        _songs = songs;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load songs';
        _loading = false;
      });
    }
  }

  Future<void> _openSong(Map<String, dynamic> song) async {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _SongDetailSheet(repository: widget.repository, song: song),
    );
  }

  String _text(Object? value) => value == null || value.toString().isEmpty ? '-' : value.toString();

  String _artistName(Map<String, dynamic> song) {
    final artists = song['artists'];
    if (artists is Map && artists['name'] != null) return artists['name'].toString();
    return 'Unknown Artist';
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  key: const Key('catalogue-search'),
                  controller: _query,
                  decoration: const InputDecoration(hintText: 'Search songs by title'),
                  onSubmitted: (_) {
                    _page = 0;
                    _load();
                  },
                ),
              ),
              const SizedBox(width: 12),
              FilledButton(
                onPressed: () {
                  _page = 0;
                  _load();
                },
                child: const Text('Search'),
              ),
            ],
          ),
        ),
        Expanded(child: _buildBody()),
      ],
    );
  }

  Widget _buildBody() {
    if (_loading) return const Center(child: CircularProgressIndicator());
    if (_error != null) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error!),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: _load, child: const Text('Try again')),
          ],
        ),
      );
    }
    if (_songs.isEmpty) return const Center(child: Text('No songs found'));
    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
      itemCount: _songs.length + 1,
      separatorBuilder: (_, __) => const Divider(height: 1),
      itemBuilder: (context, index) {
        if (index == _songs.length) {
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: _page == 0 ? null : () {
                    _page--;
                    _load();
                  },
                  child: const Text('Previous'),
                ),
                Text('Page ${_page + 1}'),
                TextButton(
                  onPressed: _songs.length < 25 ? null : () {
                    _page++;
                    _load();
                  },
                  child: const Text('Next'),
                ),
              ],
            ),
          );
        }
        final song = _songs[index];
        return ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(_text(song['title'])),
          subtitle: Text(
            '${_artistName(song)} • ${song['is_published'] == true ? 'published' : 'unpublished'} • key ${_text(song['recording_key'])}',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12),
          ),
          trailing: const Icon(Icons.chevron_right_rounded),
          onTap: () => _openSong(song),
        );
      },
    );
  }
}

class _SongDetailSheet extends StatefulWidget {
  const _SongDetailSheet({required this.repository, required this.song});

  final AdminRepository repository;
  final Map<String, dynamic> song;

  @override
  State<_SongDetailSheet> createState() => _SongDetailSheetState();
}

class _SongDetailSheetState extends State<_SongDetailSheet> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _assets = const [];
  List<DuplicateGroup> _duplicates = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final songId = widget.song['id'] as String;
      final assets = await widget.repository.songAssets(songId);
      final duplicates = await widget.repository.duplicateCandidates();
      final mine = duplicates
          .where((group) => group.songIds.contains(songId))
          .toList();
      if (!mounted) return;
      setState(() {
        _assets = assets;
        _duplicates = mine;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load song details';
        _loading = false;
      });
    }
  }

  String _bytes(int? bytes) {
    if (bytes == null || bytes <= 0) return '0 B';
    if (bytes >= 1 << 20) return '${(bytes / (1 << 20)).toStringAsFixed(2)} MB';
    if (bytes >= 1 << 10) return '${(bytes / (1 << 10)).toStringAsFixed(1)} KB';
    return '$bytes B';
  }

  @override
  Widget build(BuildContext context) {
    final song = widget.song;
    final artists = song['artists'];
    final artistName = artists is Map ? (artists['name']?.toString() ?? 'Unknown Artist') : 'Unknown Artist';
    final albums = song['albums'];
    final albumTitle = albums is Map ? (albums['title']?.toString() ?? '-') : '-';
    return SafeArea(
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.8,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : _error != null
                  ? Center(child: Text(_error!))
                  : ListView(
                      children: [
                        Text(
                          (song['title'] as String?) ?? 'Untitled',
                          style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '$artistName • Album: $albumTitle',
                          style: const TextStyle(color: Color(0xFFA4A4AE)),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Recording key: ${song['recording_key'] ?? '-'}',
                          style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12),
                        ),
                        Text(
                          'Duration: ${song['duration_ms'] ?? '-'} ms • ${song['is_published'] == true ? 'Published' : 'Unpublished'}',
                          style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12),
                        ),
                        const SizedBox(height: 20),
                        Text('Audio assets', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
                        const SizedBox(height: 8),
                        if (_assets.isEmpty)
                          const Text('No audio assets linked', style: TextStyle(color: Color(0xFFA4A4AE)))
                        else
                          for (final asset in _assets)
                            Container(
                              margin: const EdgeInsets.only(bottom: 8),
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: const Color(0xFF19191F),
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    '${asset['format'] ?? '-'} • ${asset['codec'] ?? '-'} • ${_bytes((asset['size_bytes'] as num?)?.toInt())} • ${asset['status'] ?? '-'}',
                                    style: const TextStyle(fontWeight: FontWeight.w600),
                                  ),
                                  const SizedBox(height: 4),
                                  SelectableText(
                                    'Checksum: ${asset['checksum_sha256'] ?? '-'}',
                                    style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12),
                                  ),
                                  SelectableText(
                                    'Storage key: ${asset['storage_key'] ?? '-'}',
                                    style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12),
                                  ),
                                  Text(
                                    'Lossless: ${asset['is_lossless'] == true ? 'yes' : 'no'} • Source quality: ${asset['source_quality'] ?? '-'}',
                                    style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12),
                                  ),
                                ],
                              ),
                            ),
                        const SizedBox(height: 20),
                        Text('Duplicate candidates', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
                        const SizedBox(height: 8),
                        if (_duplicates.isEmpty)
                          const Text('No duplicates found for this song', style: TextStyle(color: Color(0xFFA4A4AE)))
                        else
                          for (final group in _duplicates)
                            ListTile(
                              dense: true,
                              contentPadding: EdgeInsets.zero,
                              title: Text('${group.kind}: ${group.value}'),
                              subtitle: Text('${group.songIds.length} songs: ${group.songIds.join(', ')}'),
                            ),
                      ],
                    ),
        ),
      ),
    );
  }
}
