import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:peach_music/core/theme.dart';
import 'package:peach_music/data/models/song.dart';
import 'package:peach_music/data/repositories/catalogue_repository.dart';
import 'package:peach_music/data/repositories/library_repository.dart';
import 'package:peach_music/features/home/home_controller.dart';
import 'package:peach_music/features/home/home_screen.dart';

import 'helpers/fakes.dart';

const _songA = Song(id: 's1', title: 'Tumaini', artistName: 'Sauti Band', primaryArtistId: 'a1', durationMs: 200000);
const _songB = Song(id: 's2', title: 'Song B', artistName: 'Sauti Band', primaryArtistId: 'a1', durationMs: 180000);

ProviderContainer makeContainer({
  required FakeCatalogueRepository catalogue,
  required InMemoryLibraryApi api,
}) {
  final container = ProviderContainer(overrides: [
    catalogueRepositoryProvider.overrideWithValue(catalogue),
    libraryRepositoryProvider.overrideWithValue(LibraryRepository(api)),
  ]);
  addTearDown(container.dispose);
  return container;
}

void main() {
  test('greeting boundaries 11:59, 12:00, 16:59 and 17:00 are correct', () {
    expect(greetingFor(DateTime(2026, 12, 24, 11, 59)), 'Good morning');
    expect(greetingFor(DateTime(2026, 12, 24, 12, 0)), 'Good afternoon');
    expect(greetingFor(DateTime(2026, 12, 24, 16, 59)), 'Good afternoon');
    expect(greetingFor(DateTime(2026, 12, 24, 17, 0)), 'Good evening');
  });

  test('a new user with no history gets greeting and recently added only', () async {
    final catalogue = FakeCatalogueRepository(recent: const [_songA]);
    final container = makeContainer(catalogue: catalogue, api: InMemoryLibraryApi());
    final state = await container.read(homeControllerProvider.future);

    expect(state.greeting, isNotEmpty);
    expect(state.recentlyAdded.map((song) => song.id).toList(), ['s1']);
    expect(state.continueListening, isEmpty);
    expect(state.becauseYouListenedTo, isNull);
    expect(state.yourPlaylists, isEmpty);
    expect(state.newForYou, isEmpty);
  });

  test('a user with history gets "Because you listened to <artist>" and songs by that artist', () async {
    final now = DateTime.now().toUtc().toIso8601String();
    final api = InMemoryLibraryApi(
      songs: {
        's1': {
          'id': 's1',
          'title': 'Tumaini',
          'primary_artist_id': 'a1',
          'artists': {'name': 'Sauti Band'},
          'duration_ms': 200000,
        },
      },
    );
    api.historyRows.addAll([
      {'id': 'h1', 'song_id': 's1', 'played_at': now, 'completed': true},
      {'id': 'h2', 'song_id': 's1', 'played_at': now, 'completed': true},
    ]);
    final catalogue = FakeCatalogueRepository(
      recent: const [_songA, _songB],
      byArtist: const {'a1': [_songA, _songB]},
    );
    final container = makeContainer(catalogue: catalogue, api: api);

    final state = await container.read(homeControllerProvider.future);

    expect(state.continueListening.single.id, 's1');
    expect(state.becauseYouListenedTo, isNotNull);
    expect(state.becauseYouListenedTo!.artistName, 'Sauti Band');
    expect(state.becauseYouListenedTo!.songs.map((song) => song.id).toList(), ['s1', 's2']);
    // Songs already shown in the artist section are not repeated in New for you.
    expect(state.newForYou, isEmpty);
  });

  test('playlists from the library appear on Home', () async {
    final api = InMemoryLibraryApi();
    await api.insertPlaylist({'owner_id': 'user-1', 'name': 'Late night'});
    final container = makeContainer(catalogue: FakeCatalogueRepository(), api: api);
    final state = await container.read(homeControllerProvider.future);

    expect(state.yourPlaylists.single.name, 'Late night');
  });

  testWidgets('a section with an empty list is hidden', (tester) async {
    final container = ProviderContainer(overrides: [
      catalogueRepositoryProvider.overrideWithValue(FakeCatalogueRepository()),
      libraryRepositoryProvider.overrideWithValue(LibraryRepository(InMemoryLibraryApi())),
    ]);
    addTearDown(container.dispose);

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(theme: peachTheme(), home: const HomeScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('home-greeting')), findsOneWidget);
    expect(find.text('Recently added'), findsNothing);
    expect(find.text('Continue listening'), findsNothing);
    expect(find.textContaining('Because you listened to'), findsNothing);
    expect(find.text('Your playlists'), findsNothing);
    expect(find.text('New for you'), findsNothing);
    expect(find.text('The catalogue is quiet'), findsOneWidget);
  });

  testWidgets('Home shows the because-you-listened-to section with real rows', (tester) async {
    final now = DateTime.now().toUtc().toIso8601String();
    final api = InMemoryLibraryApi(
      songs: {
        's1': {
          'id': 's1',
          'title': 'Tumaini',
          'primary_artist_id': 'a1',
          'artists': {'name': 'Sauti Band'},
          'duration_ms': 200000,
        },
      },
    );
    api.historyRows.add({'id': 'h1', 'song_id': 's1', 'played_at': now, 'completed': true});
    final catalogue = FakeCatalogueRepository(
      recent: const [_songA],
      byArtist: const {'a1': [_songA, _songB]},
    );
    final container = ProviderContainer(overrides: [
      catalogueRepositoryProvider.overrideWithValue(catalogue),
      libraryRepositoryProvider.overrideWithValue(LibraryRepository(api)),
    ]);
    addTearDown(container.dispose);

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(theme: peachTheme(), home: const HomeScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Because you listened to Sauti Band'), findsOneWidget);
    expect(find.text('Continue listening'), findsOneWidget);
    expect(find.text('Recently added'), findsOneWidget);
    expect(find.text('Tumaini'), findsWidgets);
  });
}
