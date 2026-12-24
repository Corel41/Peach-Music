import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:peach_music/core/theme.dart';
import 'package:peach_music/data/models/song.dart';
import 'package:peach_music/data/repositories/library_repository.dart';
import 'package:peach_music/features/library/library_screen.dart';

import 'helpers/fakes.dart';

void main() {
  testWidgets('empty library shows the favourites empty state', (tester) async {
    final container = ProviderContainer(
      overrides: [
        libraryRepositoryProvider.overrideWithValue(LibraryRepository(InMemoryLibraryApi())),
      ],
    );
    addTearDown(container.dispose);

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(theme: peachTheme(), home: const LibraryScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('No favourites yet'), findsOneWidget);
    expect(find.text('Tap the heart on a song to save it here.'), findsOneWidget);
    expect(find.text('Favourites'), findsOneWidget);
    expect(find.text('Playlists'), findsOneWidget);
    expect(find.text('History'), findsOneWidget);
    expect(find.text('Downloads'), findsOneWidget);
  });

  testWidgets('favourites tab lists saved songs', (tester) async {
    final api = InMemoryLibraryApi(
      songModels: const {'s1': Song(id: 's1', title: 'Tumaini', artistName: 'Sauti Band')},
    );
    await api.addFavorite('song', 's1');
    final container = ProviderContainer(
      overrides: [
        libraryRepositoryProvider.overrideWithValue(LibraryRepository(api)),
      ],
    );
    addTearDown(container.dispose);

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(theme: peachTheme(), home: const LibraryScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Tumaini'), findsOneWidget);
    expect(find.text('Sauti Band'), findsOneWidget);
  });
}
