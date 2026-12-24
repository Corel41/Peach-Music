import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/models/song.dart';
import '../../data/repositories/catalogue_repository.dart';
import '../../services/local_db.dart';

class SearchState {
  const SearchState({
    this.query = '',
    this.results = const [],
    this.isLoading = false,
    this.error,
    this.history = const [],
    this.recentlyAdded = const [],
    this.hasSearched = false,
  });

  final String query;
  final List<Song> results;
  final bool isLoading;
  final String? error;
  final List<String> history;
  final List<Song> recentlyAdded;
  final bool hasSearched;

  SearchState copyWith({
    String? query,
    List<Song>? results,
    bool? isLoading,
    String? error,
    bool clearError = false,
    List<String>? history,
    List<Song>? recentlyAdded,
    bool? hasSearched,
  }) {
    return SearchState(
      query: query ?? this.query,
      results: results ?? this.results,
      isLoading: isLoading ?? this.isLoading,
      error: clearError ? null : (error ?? this.error),
      history: history ?? this.history,
      recentlyAdded: recentlyAdded ?? this.recentlyAdded,
      hasSearched: hasSearched ?? this.hasSearched,
    );
  }
}

final searchControllerProvider =
    AsyncNotifierProvider<SearchController, SearchState>(SearchController.new);

/// Debounced catalogue search with local history. No trending searches exist in
/// the MVP because there is no real aggregate to show yet.
class SearchController extends AsyncNotifier<SearchState> {
  static const debounceDuration = Duration(milliseconds: 300);

  Timer? _debounce;
  int _requestId = 0;

  @override
  Future<SearchState> build() async {
    ref.onDispose(() => _debounce?.cancel());
    var history = <String>[];
    var recent = <Song>[];
    try {
      history = await ref.read(searchHistoryStoreProvider).load();
    } catch (_) {
      history = const [];
    }
    try {
      recent = await ref.read(catalogueRepositoryProvider).recentCatalogue();
    } catch (_) {
      recent = const [];
    }
    return SearchState(history: history, recentlyAdded: recent);
  }

  /// Called on every keystroke. Fires one repository call after the debounce.
  Future<void> search(String query) async {
    _debounce?.cancel();
    final trimmed = query.trim();
    final current = state.valueOrNull ?? const SearchState();
    _requestId++;
    if (trimmed.isEmpty) {
      state = AsyncData(current.copyWith(
        query: '',
        results: const [],
        isLoading: false,
        hasSearched: false,
        clearError: true,
      ));
      return;
    }
    state = AsyncData(current.copyWith(query: trimmed, isLoading: true, clearError: true));
    final requestId = _requestId;
    _debounce = Timer(debounceDuration, () => _run(trimmed, requestId));
  }

  /// Runs a past query right away.
  Future<void> selectHistory(String query) async {
    _debounce?.cancel();
    final trimmed = query.trim();
    if (trimmed.isEmpty) return;
    final current = state.valueOrNull ?? const SearchState();
    _requestId++;
    final requestId = _requestId;
    state = AsyncData(current.copyWith(query: trimmed, isLoading: true, clearError: true));
    await _run(trimmed, requestId);
  }

  /// Retries the current query.
  Future<void> retry() async {
    final current = state.valueOrNull ?? const SearchState();
    if (current.query.trim().isEmpty) return;
    _requestId++;
    final requestId = _requestId;
    state = AsyncData(current.copyWith(isLoading: true, clearError: true));
    await _run(current.query.trim(), requestId);
  }

  Future<void> _run(String query, int requestId) async {
    try {
      final results = await ref.read(catalogueRepositoryProvider).search(query);
      var history = state.valueOrNull?.history ?? const <String>[];
      try {
        history = await ref.read(searchHistoryStoreProvider).add(query);
      } catch (_) {
        // History is a convenience; search results still show without it.
      }
      if (requestId != _requestId) return;
      final current = state.valueOrNull ?? const SearchState();
      state = AsyncData(current.copyWith(
        query: query,
        results: results,
        isLoading: false,
        hasSearched: true,
        history: history,
        clearError: true,
      ));
    } catch (_) {
      if (requestId != _requestId) return;
      final current = state.valueOrNull ?? const SearchState();
      state = AsyncData(current.copyWith(
        results: const [],
        isLoading: false,
        hasSearched: true,
        error: 'Search is not available. Check your connection and try again.',
      ));
    }
  }

  Future<void> clear() async {
    _debounce?.cancel();
    _requestId++;
    final current = state.valueOrNull ?? const SearchState();
    state = AsyncData(current.copyWith(
      query: '',
      results: const [],
      isLoading: false,
      hasSearched: false,
      clearError: true,
    ));
  }

  Future<void> clearHistory() async {
    try {
      await ref.read(searchHistoryStoreProvider).clear();
    } catch (_) {
      // Nothing else to do when local storage is unavailable.
    }
    final current = state.valueOrNull ?? const SearchState();
    state = AsyncData(current.copyWith(history: const []));
  }
}
