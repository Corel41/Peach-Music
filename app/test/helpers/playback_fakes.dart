import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:peach_music/data/models/song.dart';
import 'package:peach_music/data/repositories/catalogue_repository.dart';
import 'package:peach_music/data/repositories/download_repository.dart';
import 'package:peach_music/data/repositories/library_repository.dart';
import 'package:peach_music/data/repositories/playback_url_repository.dart';
import 'package:peach_music/features/auth/auth_controller.dart';
import 'package:peach_music/features/player/mini_player.dart';
import 'package:peach_music/services/audio_handler.dart';
import 'package:peach_music/services/download_service.dart';
import 'package:peach_music/services/playback_service.dart';

import 'fakes.dart';

const songA = Song(id: 's1', title: 'Tumaini', artistName: 'Sauti Band', durationMs: 200000);
const songB = Song(id: 's2', title: 'Song B', artistName: 'Artist B', durationMs: 180000);
const songC = Song(id: 's3', title: 'Song C', artistName: 'Artist C', durationMs: 160000);
const songD = Song(id: 's4', title: 'Song D', artistName: 'Artist D', durationMs: 140000);

class PlaybackHarness {
  PlaybackHarness({
    Map<String, String>? urls,
    this.libraryApi,
    this.catalogue,
    DownloadRepository? downloadRepository,
    this.offline = false,
    int seed = 1,
  })  : _downloadRepository = downloadRepository ?? DownloadRepository(InMemoryDownloadApi()),
        engine = FakePlaybackEngine(),
        urlRepository = FakePlaybackUrlRepository(urls ??
            const {
              's1': 'https://r2.example/s1',
              's2': 'https://r2.example/s2',
              's3': 'https://r2.example/s3',
              's4': 'https://r2.example/s4',
            }),
        queueStore = FakeQueueStore(),
        seed = seed {
    container = ProviderContainer(overrides: [
      playbackEngineProvider.overrideWithValue(engine),
      playbackUrlRepositoryProvider.overrideWithValue(urlRepository),
      queueStoreProvider.overrideWithValue(queueStore),
      libraryRepositoryProvider.overrideWithValue(LibraryRepository(libraryApi ?? InMemoryLibraryApi())),
      catalogueRepositoryProvider.overrideWithValue(catalogue ?? FakeCatalogueRepository()),
      randomProvider.overrideWithValue(Random(seed)),
      currentUserIdProvider.overrideWithValue(null),
      downloadRepositoryProvider.overrideWithValue(_downloadRepository),
      offlineCheckProvider.overrideWithValue(() async => offline),
    ]);
  }

  final FakePlaybackEngine engine;
  final FakePlaybackUrlRepository urlRepository;
  final FakeQueueStore queueStore;
  final InMemoryLibraryApi? libraryApi;
  final FakeCatalogueRepository? catalogue;
  final DownloadRepository _downloadRepository;
  final bool offline;
  final int seed;
  late final ProviderContainer container;

  PlaybackController get controller => container.read(playbackControllerProvider.notifier);

  PlaybackState get state => container.read(playbackControllerProvider);

  void dispose() => container.dispose();
}

void main() {
  test('playSong fetches a URL once and sets currentSong', () async {
    final harness = PlaybackHarness();
    addTearDown(harness.dispose);
    harness.container.read(playbackControllerProvider);

    await harness.controller.playSong(songA);

    expect(harness.urlRepository.calls, ['s1']);
    expect(harness.engine.loadedUrls, ['https://r2.example/s1']);
    expect(harness.state.currentSong?.id, 's1');
    expect(harness.state.isPlaying, isTrue);
    expect(harness.state.queue.single.id, 's1');
  });

  test('URL failure sets the error message and advances to the next track', () async {
    final harness = PlaybackHarness(urls: {'s2': 'https://r2.example/s2'});
    addTearDown(harness.dispose);
    harness.container.read(playbackControllerProvider);

    await harness.controller.setQueue([songA, songB], 0);

    expect(harness.state.index, 1);
    expect(harness.state.currentSong?.id, 's2');
    expect(harness.state.errorMessage, 'This track is not ready to play');
    expect(harness.engine.loadedUrls, ['https://r2.example/s2']);
  });

  test('auto-advance moves index and plays the next track', () async {
    final harness = PlaybackHarness();
    addTearDown(harness.dispose);
    harness.container.read(playbackControllerProvider);
    await harness.controller.setQueue([songA, songB], 0);

    harness.engine.complete();
    await pumpEventQueue();

    expect(harness.state.index, 1);
    expect(harness.state.currentSong?.id, 's2');
    expect(harness.engine.loadedUrls.last, 'https://r2.example/s2');
  });

  test('repeat-one replays the same track at completion', () async {
    final harness = PlaybackHarness();
    addTearDown(harness.dispose);
    harness.container.read(playbackControllerProvider);
    await harness.controller.setQueue([songA, songB], 0);
    harness.controller.setLoopMode(LoopMode.one);

    harness.engine.complete();
    await pumpEventQueue();

    expect(harness.state.index, 0);
    expect(harness.state.currentSong?.id, 's1');
    expect(harness.engine.loadedUrls, ['https://r2.example/s1', 'https://r2.example/s1']);
  });

  test('shuffle covers every track exactly once before repeating', () async {
    final harness = PlaybackHarness(seed: 7);
    addTearDown(harness.dispose);
    harness.container.read(playbackControllerProvider);
    await harness.controller.setQueue([songA, songB, songC, songD], 0);
    harness.controller.setLoopMode(LoopMode.all);
    harness.controller.setShuffle(true);

    final visited = <String>[harness.state.currentSong!.id];
    for (var i = 0; i < 3; i++) {
      harness.engine.complete();
      await pumpEventQueue();
      visited.add(harness.state.currentSong!.id);
    }

    expect(visited.toSet().length, 4);
    expect(visited.toSet(), {'s1', 's2', 's3', 's4'});
  });

  test('addToQueue and playNext keep the expected order', () async {
    final harness = PlaybackHarness();
    addTearDown(harness.dispose);
    harness.container.read(playbackControllerProvider);
    await harness.controller.playSong(songA);

    harness.controller.addToQueue(songC);
    harness.controller.playNext(songB);

    expect(harness.state.queue.map((song) => song.id).toList(), ['s1', 's2', 's3']);
    expect(harness.state.index, 0);
  });

  test('saving the queue as a playlist sends the ordered song ids', () async {
    final api = InMemoryLibraryApi();
    final harness = PlaybackHarness(libraryApi: api);
    addTearDown(harness.dispose);
    harness.container.read(playbackControllerProvider);
    await harness.controller.setQueue([songC, songA, songB], 0);

    final playlistId = await harness.controller.saveQueueAsPlaylist('Road trip');

    expect(playlistId, 'pl-1');
    expect(api.playlists.single['name'], 'Road trip');
    final rows = await api.listPlaylistSongRows(playlistId!);
    expect(rows.map((row) => row['song_id']).toList(), ['s3', 's1', 's2']);
    expect(rows.map((row) => row['position']).toList(), [0, 1, 2]);
  });

  testWidgets('mini-player shows the current title while playing', (tester) async {
    final harness = PlaybackHarness();
    addTearDown(harness.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: harness.container,
        child: const MaterialApp(
          home: Scaffold(bottomNavigationBar: MiniPlayer()),
        ),
      ),
    );
    expect(find.byKey(const Key('mini-player')), findsNothing);

    await harness.controller.playSong(songA);
    await tester.pump();

    expect(find.byKey(const Key('mini-player')), findsOneWidget);
    expect(find.text('Tumaini'), findsOneWidget);
  });
}
