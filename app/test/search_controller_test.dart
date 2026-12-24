import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:peach_music/data/models/song.dart';
import 'package:peach_music/data/repositories/catalogue_repository.dart';
import 'package:peach_music/features/search/search_controller.dart';
import 'package:peach_music/features/search/search_screen.dart';
import 'package:peach_music/services/local_db.dart';
import 'package:peach_music/widgets/state_views.dart';

class FakeCatalogueRepository implements CatalogueRepository {
  FakeCatalogueRepository({this.results = const [], this.recent = const []});

  final List<Song> results;
  final List<Song> recent;
  final List<String> searchCalls = [];

  @override
  Future<List<Song>> search(String query, {int limit = 20, int offset = 0}) async {
    searchCalls.add(query);
    return results;
  }

  @override
  Future<List<Song>> recentCatalogue({int limit = 20}) async => recent;

  @override
  Future<Song?> getSong(String id) async => null;

  @override
  Future<List<Song>> songsByArtist(String artistId, {int limit = 10}) async => const [];
}

class FakeHistoryStore implements SearchHistoryStore {
  FakeHistoryStore([List<String>? initial]) : entries = List.of(initial ?? const []);

  List<String> entries;

  @override
  Future<List<String>> load() async => List.of(entries);

  @override
  Future<List<String>> add(String query) async {
    entries = mergeSearchHistory(entries, query);
    return List.of(entries);
  }

  @override
  Future<void> clear() async {
    entries = [];
  }
}

const _song = Song(id: 's1', title: 'Tumaini', artistName: 'Sauti Band', durationMs: 200000);

void main() {
  ProviderContainer makeContainer({
    required FakeCatalogueRepository catalogue,
    SearchHistoryStore? history,
  }) {
    final container = ProviderContainer(
      overrides: [
        catalogueRepositoryProvider.overrideWithValue(catalogue),
        searchHistoryStoreProvider.overrideWithValue(history ?? FakeHistoryStore()),
      ],
    );
    addTearDown(container.dispose);
    return container;
  }

  test('typing fires one repository call after the debounce, not three', () async {
    final catalogue = FakeCatalogueRepository(results: const [_song]);
    final container = makeContainer(catalogue: catalogue);
    await container.read(searchControllerProvider.future);
    final notifier = container.read(searchControllerProvider.notifier);

    await notifier.search('t');
    await notifier.search('tu');
    await notifier.search('tum');
    expect(catalogue.searchCalls, isEmpty);

    await Future<void>.delayed(const Duration(milliseconds: 420));

    expect(catalogue.searchCalls, ['tum']);
    final state = container.read(searchControllerProvider).valueOrNull!;
    expect(state.results.single.title, 'Tumaini');
    expect(state.isLoading, isFalse);
    expect(state.hasSearched, isTrue);
  });

  test('search history is newest-first, de-duplicated and capped at 20', () async {
    var history = <String>[];
    for (var i = 0; i < 25; i++) {
      history = mergeSearchHistory(history, 'query $i');
    }
    expect(history.length, 20);
    expect(history.first, 'query 24');
    expect(history.last, 'query 5');

    history = mergeSearchHistory(history, 'query 10');
    expect(history.length, 20);
    expect(history.first, 'query 10');
    expect(history.where((item) => item == 'query 10').length, 1);
  });

  test('a new user with no history gets recently added from the catalogue', () async {
    final catalogue = FakeCatalogueRepository(recent: const [_song]);
    final container = makeContainer(catalogue: catalogue);
    final state = await container.read(searchControllerProvider.future);

    expect(state.history, isEmpty);
    expect(state.recentlyAdded.single.title, 'Tumaini');
  });

  test('empty results are an empty state, not an error', () async {
    final catalogue = FakeCatalogueRepository(results: const []);
    final container = makeContainer(catalogue: catalogue);
    await container.read(searchControllerProvider.future);
    final notifier = container.read(searchControllerProvider.notifier);

    await notifier.selectHistory('nothing');

    final state = container.read(searchControllerProvider).valueOrNull!;
    expect(state.results, isEmpty);
    expect(state.error, isNull);
    expect(state.hasSearched, isTrue);
  });

  testWidgets('search screen shows the empty state when no song matches', (tester) async {
    final catalogue = FakeCatalogueRepository(results: const []);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          catalogueRepositoryProvider.overrideWithValue(catalogue),
          searchHistoryStoreProvider.overrideWithValue(FakeHistoryStore()),
        ],
        child: const MaterialApp(home: SearchScreen()),
      ),
    );
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('search-field')), 'zzzz');
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();

    expect(find.text('No songs found'), findsOneWidget);
    expect(find.byType(ErrorStateView), findsNothing);
    expect(catalogue.searchCalls, ['zzzz']);
  });

  test('selecting history searches right away', () async {
    final catalogue = FakeCatalogueRepository(results: const [_song]);
    final container = makeContainer(catalogue: catalogue, history: FakeHistoryStore(['tumaini']));
    final initial = await container.read(searchControllerProvider.future);
    expect(initial.history, ['tumaini']);
    final notifier = container.read(searchControllerProvider.notifier);

    await notifier.selectHistory('tumaini');

    expect(catalogue.searchCalls, ['tumaini']);
    final state = container.read(searchControllerProvider).valueOrNull!;
    expect(state.results.single.id, 's1');
  });
}
