import 'package:flutter_test/flutter_test.dart';
import 'package:peach_music/data/models/song.dart';
import 'package:peach_music/data/repositories/library_repository.dart';

import 'helpers/fakes.dart';

Map<String, Song> get _songs => const {
      's1': Song(id: 's1', title: 'Tumaini', artistName: 'Sauti Band'),
      's2': Song(id: 's2', title: 'Song B', artistName: 'Artist B'),
      's3': Song(id: 's3', title: 'Song C', artistName: 'Artist C'),
    };

void main() {
  group('favourites', () {
    test('toggle favourite inserts then deletes', () async {
      final api = InMemoryLibraryApi(songModels: _songs);
      final repo = LibraryRepository(api);

      expect(await repo.isFavorite(FavoriteType.song, 's1'), isFalse);
      expect(await repo.toggleFavorite(FavoriteType.song, 's1'), isTrue);
      expect(await repo.isFavorite(FavoriteType.song, 's1'), isTrue);
      expect((await repo.listFavorites(FavoriteType.song)).single.id, 's1');

      expect(await repo.toggleFavorite(FavoriteType.song, 's1'), isFalse);
      expect(await repo.isFavorite(FavoriteType.song, 's1'), isFalse);
      expect(await repo.listFavorites(FavoriteType.song), isEmpty);
    });
  });

  group('playlists', () {
    test('reorderPlaylist writes sequential positions 0..n-1', () async {
      final api = InMemoryLibraryApi(songModels: _songs);
      final repo = LibraryRepository(api);
      final id = await repo.createPlaylist('Mix');
      await repo.addSongToPlaylist(id, 's1');
      await repo.addSongToPlaylist(id, 's2');
      await repo.addSongToPlaylist(id, 's3');

      await repo.reorderPlaylist(id, ['s3', 's1', 's2']);

      final rows = await api.listPlaylistSongRows(id);
      expect(rows.map((row) => row['song_id']).toList(), ['s3', 's1', 's2']);
      expect(rows.map((row) => row['position']).toList(), [0, 1, 2]);
    });

    test('addSongToPlaylist ignores a song already in the playlist', () async {
      final api = InMemoryLibraryApi(songModels: _songs);
      final repo = LibraryRepository(api);
      final id = await repo.createPlaylist('Mix');
      await repo.addSongToPlaylist(id, 's1');
      await repo.addSongToPlaylist(id, 's1');

      final rows = await api.listPlaylistSongRows(id);
      expect(rows.length, 1);
      expect(rows.single['position'], 0);
    });

    test('deleting a playlist removes its playlist_songs rows', () async {
      final api = InMemoryLibraryApi(songModels: _songs);
      final repo = LibraryRepository(api);
      final id = await repo.createPlaylist('Mix');
      await repo.addSongToPlaylist(id, 's1');
      await repo.addSongToPlaylist(id, 's2');
      expect(api.playlistSongs.length, 2);

      await repo.deletePlaylist(id);

      expect(api.playlists, isEmpty);
      expect(api.playlistSongs, isEmpty);
    });

    test('duplicatePlaylist copies songs in order into a new playlist for the same user', () async {
      final api = InMemoryLibraryApi(userId: 'user-1', songModels: _songs);
      final repo = LibraryRepository(api);
      final id = await repo.createPlaylist('Mix');
      await repo.addSongToPlaylist(id, 's2');
      await repo.addSongToPlaylist(id, 's1');

      final copyId = await repo.duplicatePlaylist(id);

      expect(copyId, isNot(id));
      final copy = await repo.getPlaylistWithSongs(copyId);
      expect(copy.playlist.name, 'Copy of Mix');
      expect(copy.playlist.ownerId, 'user-1');
      expect(copy.songs.map((song) => song.id).toList(), ['s2', 's1']);
      final original = await repo.getPlaylistWithSongs(id);
      expect(original.songs.map((song) => song.id).toList(), ['s2', 's1']);
    });

    test('removeSongFromPlaylist renumbers the rest', () async {
      final api = InMemoryLibraryApi(songModels: _songs);
      final repo = LibraryRepository(api);
      final id = await repo.createPlaylist('Mix');
      await repo.addSongToPlaylist(id, 's1');
      await repo.addSongToPlaylist(id, 's2');
      await repo.addSongToPlaylist(id, 's3');

      await repo.removeSongFromPlaylist(id, 's2');

      final result = await repo.getPlaylistWithSongs(id);
      expect(result.songs.map((song) => song.id).toList(), ['s1', 's3']);
      final rows = await api.listPlaylistSongRows(id);
      expect(rows.map((row) => row['position']).toList(), [0, 1]);
    });
  });

  group('history', () {
    test('groups 23:50 yesterday and 00:10 today under different headers', () {
      final now = DateTime(2026, 12, 24, 10, 0);
      final entries = [
        HistoryEntry(song: _songs['s1']!, playedAt: DateTime(2026, 12, 23, 23, 50)),
        HistoryEntry(song: _songs['s2']!, playedAt: DateTime(2026, 12, 24, 0, 10)),
      ];

      final days = groupHistoryByDay(entries, now: now);

      expect(days.length, 2);
      expect(days[0].label, 'Today');
      expect(days[0].entries.single.song.id, 's2');
      expect(days[1].label, 'Yesterday');
      expect(days[1].entries.single.song.id, 's1');
    });

    test('recordPlayback calls record_listening with the given values', () async {
      final api = InMemoryLibraryApi(songModels: _songs);
      final repo = LibraryRepository(api);

      await repo.recordPlayback('s1', 200000, true);

      expect(api.recordedListenings.single, ['s1', '200000', 'true']);
    });
  });
}
