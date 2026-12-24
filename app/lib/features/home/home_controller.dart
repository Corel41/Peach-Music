import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../data/models/song.dart';
import '../../data/repositories/catalogue_repository.dart';
import '../../data/repositories/library_repository.dart';

/// Greeting from local time: morning before 12:00, afternoon before 17:00.
String greetingFor(DateTime now) {
  final local = now.toLocal();
  if (local.hour < 12) return 'Good morning';
  if (local.hour < 17) return 'Good afternoon';
  return 'Good evening';
}

class BecauseYouListenedTo {
  const BecauseYouListenedTo({required this.artistId, required this.artistName, required this.songs});

  final String artistId;
  final String artistName;
  final List<Song> songs;
}

class HomeState {
  const HomeState({
    required this.greeting,
    this.continueListening = const [],
    this.recentlyAdded = const [],
    this.yourPlaylists = const [],
    this.becauseYouListenedTo,
    this.newForYou = const [],
  });

  final String greeting;
  final List<Song> continueListening;
  final List<Song> recentlyAdded;
  final List<PlaylistSummary> yourPlaylists;
  final BecauseYouListenedTo? becauseYouListenedTo;
  final List<Song> newForYou;

  bool get hasSections =>
      continueListening.isNotEmpty ||
      recentlyAdded.isNotEmpty ||
      yourPlaylists.isNotEmpty ||
      (becauseYouListenedTo?.songs.isNotEmpty ?? false) ||
      newForYou.isNotEmpty;
}

final homeControllerProvider =
    AsyncNotifierProvider<HomeController, HomeState>(HomeController.new);

/// Home data built only from real rows: listening history, playlists, followed
/// artists and the published catalogue. Empty sections stay hidden and no
/// popularity numbers are shown.
class HomeController extends AsyncNotifier<HomeState> {
  @override
  Future<HomeState> build() async {
    final greeting = greetingFor(DateTime.now());
    try {
      final library = ref.read(libraryRepositoryProvider);
      final catalogue = ref.read(catalogueRepositoryProvider);

      var history = <HistoryEntry>[];
      try {
        history = await library.listHistory(limit: 50);
      } catch (_) {
        history = const [];
      }

      var playlists = <PlaylistSummary>[];
      try {
        playlists = await library.listPlaylists();
      } catch (_) {
        playlists = const [];
      }

      var followedIds = <String>[];
      try {
        followedIds = await library.followedArtistIds();
      } catch (_) {
        followedIds = const [];
      }

      var recentlyAdded = <Song>[];
      try {
        recentlyAdded = await catalogue.recentCatalogue(limit: 10);
      } catch (_) {
        recentlyAdded = const [];
      }

      // Continue listening: distinct songs, most recent first.
      final seen = <String>{};
      final continueListening = <Song>[];
      for (final entry in history) {
        if (seen.add(entry.song.id)) continueListening.add(entry.song);
        if (continueListening.length >= 10) break;
      }

      // Most-played artist in the last 30 days.
      final cutoff = DateTime.now().subtract(const Duration(days: 30));
      final counts = <String, int>{};
      final artistNames = <String, String>{};
      for (final entry in history) {
        final artistId = entry.song.primaryArtistId;
        if (artistId == null || entry.playedAt.isBefore(cutoff)) continue;
        counts[artistId] = (counts[artistId] ?? 0) + 1;
        artistNames[artistId] = entry.song.artistName;
      }
      BecauseYouListenedTo? because;
      if (counts.isNotEmpty) {
        final topArtistId = counts.entries.reduce((a, b) => a.value >= b.value ? a : b).key;
        try {
          final songs = await catalogue.songsByArtist(topArtistId, limit: 5);
          if (songs.isNotEmpty) {
            because = BecauseYouListenedTo(
              artistId: topArtistId,
              artistName: artistNames[topArtistId] ?? songs.first.artistName,
              songs: songs,
            );
          }
        } catch (_) {
          because = null;
        }
      }

      // New for you: songs by artists followed or played, minus repeats.
      final artistIds = <String>{
        if (because != null) because.artistId,
        ...followedIds,
        for (final entry in history)
          if (entry.song.primaryArtistId != null) entry.song.primaryArtistId!,
      };
      final shown = <String>{
        ...continueListening.map((song) => song.id),
        if (because != null) ...because.songs.map((song) => song.id),
      };
      final newForYou = <Song>[];
      for (final artistId in artistIds) {
        if (newForYou.length >= 10) break;
        try {
          final songs = await catalogue.songsByArtist(artistId, limit: 5);
          for (final song in songs) {
            if (newForYou.length >= 10) break;
            if (shown.add(song.id)) newForYou.add(song);
          }
        } catch (_) {
          // Skip this artist when the catalogue is unavailable.
        }
      }

      return HomeState(
        greeting: greeting,
        continueListening: continueListening,
        recentlyAdded: recentlyAdded,
        yourPlaylists: playlists,
        becauseYouListenedTo: because,
        newForYou: newForYou,
      );
    } catch (_) {
      return HomeState(
        greeting: greeting,
        recentlyAdded: const [],
        continueListening: const [],
        yourPlaylists: const [],
        newForYou: const [],
      );
    }
  }
}
