import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/recording_key.dart';
import '../../data/models/acquisition_job.dart';
import '../../data/models/acquisition_request.dart';
import '../../data/models/import_track.dart';
import '../../data/models/song.dart';
import '../../data/repositories/acquisition_repository.dart';
import '../../data/repositories/catalogue_repository.dart';
import '../../data/repositories/import_repository.dart';
import '../../data/repositories/library_repository.dart';
import 'track_match.dart';

enum ImportItemStatus {
  checking,
  inCatalogue,
  missing,
  finding,
  canRequest,
  requesting,
  requested,
  ready,
  failed,
  unavailable,
}

class ImportItem {
  const ImportItem({
    required this.track,
    this.status = ImportItemStatus.checking,
    this.song,
    this.audius,
    this.jobId,
    this.jobStatus,
    this.error,
  });

  final ImportTrack track;
  final ImportItemStatus status;
  final Song? song;
  final AudiusMatch? audius;
  final String? jobId;
  final AcquisitionStatus? jobStatus;
  final String? error;

  String get cleanTitle => cleanImportTitle(track.title);
  String get cleanArtist => cleanImportArtist(track.artist);

  bool get canSave =>
      song != null &&
      (status == ImportItemStatus.inCatalogue || status == ImportItemStatus.ready);

  String get key => recordingKey(
        title: cleanTitle,
        artistName: cleanArtist,
        durationMs: track.durationMs,
      );

  ImportItem copyWith({
    ImportItemStatus? status,
    Song? song,
    AudiusMatch? audius,
    String? jobId,
    AcquisitionStatus? jobStatus,
    String? error,
    bool clearError = false,
  }) {
    return ImportItem(
      track: track,
      status: status ?? this.status,
      song: song ?? this.song,
      audius: audius ?? this.audius,
      jobId: jobId ?? this.jobId,
      jobStatus: jobStatus ?? this.jobStatus,
      error: clearError ? null : (error ?? this.error),
    );
  }
}

class ImportState {
  const ImportState({
    this.link = '',
    this.isLoading = false,
    this.error,
    this.source,
    this.items = const [],
    this.saving = false,
    this.batchRunning = false,
    this.message,
  });

  final String link;
  final bool isLoading;
  final String? error;
  final ImportPlaylist? source;
  final List<ImportItem> items;
  final bool saving;
  final bool batchRunning;
  final String? message;

  int get matchedCount => items.where((item) => item.canSave).length;
  int get missingCount =>
      items.where((item) => item.status == ImportItemStatus.missing).length;
  int get requestableCount =>
      items.where((item) => item.status == ImportItemStatus.canRequest).length;
  bool get hasPendingRequests => items.any(
        (item) =>
            item.status == ImportItemStatus.requested ||
            item.status == ImportItemStatus.requesting,
      );

  ImportState copyWith({
    String? link,
    bool? isLoading,
    String? error,
    bool clearError = false,
    ImportPlaylist? source,
    List<ImportItem>? items,
    bool? saving,
    bool? batchRunning,
    String? message,
    bool clearMessage = false,
  }) {
    return ImportState(
      link: link ?? this.link,
      isLoading: isLoading ?? this.isLoading,
      error: clearError ? null : (error ?? this.error),
      source: source ?? this.source,
      items: items ?? this.items,
      saving: saving ?? this.saving,
      batchRunning: batchRunning ?? this.batchRunning,
      message: clearMessage ? null : (message ?? this.message),
    );
  }
}

final importControllerProvider =
    AsyncNotifierProvider<ImportController, ImportState>(ImportController.new);

/// Reads a YouTube link, matches every song to the Peach catalogue and asks
/// Audius (through the Edge Functions) for missing songs.
class ImportController extends AsyncNotifier<ImportState> {
  Timer? _pollTimer;

  @override
  Future<ImportState> build() async {
    ref.onDispose(() {
      _pollTimer?.cancel();
      _pollTimer = null;
    });
    return const ImportState();
  }

  /// True while requestAllMissing is working through the song list.
  bool get batchRunning => state.valueOrNull?.batchRunning ?? false;

  void _updateItem(int index, ImportItem item) {
    final current = state.valueOrNull;
    if (current == null || index < 0 || index >= current.items.length) return;
    final items = List<ImportItem>.of(current.items);
    items[index] = item;
    state = AsyncData(current.copyWith(items: items));
  }

  Future<void> importLink(String link) async {
    _pollTimer?.cancel();
    _pollTimer = null;
    final trimmed = link.trim();
    if (trimmed.isEmpty) {
      state = AsyncData(const ImportState(error: 'Paste a YouTube playlist or video link.'));
      return;
    }
    state = AsyncData(ImportState(link: trimmed, isLoading: true));
    try {
      final playlist = await ref.read(importRepositoryProvider).fetchLink(trimmed);
      if (playlist.tracks.isEmpty) {
        state = AsyncData(ImportState(link: trimmed, error: 'No songs were found in this link.'));
        return;
      }
      final items = playlist.tracks.map((track) => ImportItem(track: track)).toList();
      state = AsyncData(ImportState(link: trimmed, source: playlist, items: items));
      await _matchItems(items.length);
    } on ImportException catch (error) {
      state = AsyncData(ImportState(link: trimmed, error: error.message));
    } catch (_) {
      state = AsyncData(ImportState(link: trimmed, error: 'Could not read this link. Try again.'));
    }
  }

  Future<void> _matchItems(int count) async {
    const chunk = 4;
    for (var start = 0; start < count; start += chunk) {
      final end = start + chunk < count ? start + chunk : count;
      await Future.wait([
        for (var i = start; i < end; i++) _matchOne(i),
      ]);
    }
  }

  Future<void> _matchOne(int index) async {
    final current = state.valueOrNull;
    if (current == null || index >= current.items.length) return;
    final item = current.items[index];
    final query = [item.cleanTitle, item.cleanArtist]
        .where((part) => part.isNotEmpty)
        .join(' ');
    try {
      final results = await ref.read(catalogueRepositoryProvider).search(query, limit: 5);
      final match = bestCatalogueMatch(item.track, results);
      final latest = state.valueOrNull?.items[index];
      if (latest == null) return;
      if (match != null) {
        _updateItem(index, latest.copyWith(status: ImportItemStatus.inCatalogue, song: match, clearError: true));
      } else {
        _updateItem(index, latest.copyWith(status: ImportItemStatus.missing, clearError: true));
      }
    } catch (_) {
      final latest = state.valueOrNull?.items[index];
      if (latest == null) return;
      _updateItem(
        index,
        latest.copyWith(status: ImportItemStatus.missing, error: 'Could not search Peach right now'),
      );
    }
  }

  Future<void> findItem(int index) async {
    final current = state.valueOrNull;
    if (current == null || index >= current.items.length) return;
    final item = current.items[index];
    _updateItem(index, item.copyWith(status: ImportItemStatus.finding, clearError: true));
    try {
      final match = await ref.read(importRepositoryProvider).findOnAudius(
            title: item.cleanTitle,
            artist: item.cleanArtist,
            durationMs: item.track.durationMs,
          );
      final latest = state.valueOrNull?.items[index];
      if (latest == null) return;
      if (match == null) {
        _updateItem(index, latest.copyWith(status: ImportItemStatus.unavailable, clearError: true));
      } else {
        _updateItem(index, latest.copyWith(status: ImportItemStatus.canRequest, audius: match, clearError: true));
      }
    } on ImportException catch (error) {
      final latest = state.valueOrNull?.items[index];
      if (latest == null) return;
      _updateItem(index, latest.copyWith(status: ImportItemStatus.missing, error: error.message));
    } catch (_) {
      final latest = state.valueOrNull?.items[index];
      if (latest == null) return;
      _updateItem(index, latest.copyWith(status: ImportItemStatus.missing, error: 'Could not check Audius'));
    }
  }

  Future<void> requestItem(int index) async {
    final current = state.valueOrNull;
    if (current == null || index >= current.items.length) return;
    final item = current.items[index];
    final match = item.audius;
    if (match == null) return;
    _updateItem(index, item.copyWith(status: ImportItemStatus.requesting, clearError: true));
    try {
      final result = await ref.read(acquisitionRepositoryProvider).request(
            recordingKey: item.key,
            sourceUrl: match.sourceUrl,
            sourceMetadata: {
              'title': item.cleanTitle,
              'artist': item.cleanArtist,
              'audius_id': match.audiusId,
              if (match.artworkUrl != null) 'artwork_url': match.artworkUrl,
              'source': 'youtube-import',
            },
          );
      final latest = state.valueOrNull?.items[index];
      if (latest == null) return;
      if (result.songId != null) {
        _updateItem(
          index,
          latest.copyWith(
            status: ImportItemStatus.ready,
            jobStatus: AcquisitionStatus.completed,
            song: Song(
              id: result.songId!,
              title: item.cleanTitle,
              artistName: item.cleanArtist,
              durationMs: item.track.durationMs,
              isPublished: true,
              assetReady: true,
            ),
          ),
        );
      } else {
        _updateItem(
          index,
          latest.copyWith(
            status: ImportItemStatus.requested,
            jobId: result.jobId,
            jobStatus: result.status,
            clearError: true,
          ),
        );
      }
      _startPolling();
    } on AcquisitionException catch (error) {
      final latest = state.valueOrNull?.items[index];
      if (latest == null) return;
      _updateItem(index, latest.copyWith(status: ImportItemStatus.failed, error: error.message));
    } catch (_) {
      final latest = state.valueOrNull?.items[index];
      if (latest == null) return;
      _updateItem(
        index,
        latest.copyWith(status: ImportItemStatus.failed, error: 'Could not request this track. Try again.'),
      );
    }
  }

  Future<void> requestAllMissing() async {
    final current = state.valueOrNull;
    if (current == null || current.batchRunning) return;
    state = AsyncData(current.copyWith(batchRunning: true, clearMessage: true, clearError: true));
    var requested = 0;
    var notFound = 0;
    final total = current.items.length;
    for (var i = 0; i < total; i++) {
      final item = state.valueOrNull?.items[i];
      if (item == null) continue;
      if (item.status == ImportItemStatus.missing) {
        await findItem(i);
        final found = state.valueOrNull?.items[i];
        if (found?.status == ImportItemStatus.canRequest) {
          await requestItem(i);
          requested++;
        } else if (found?.status == ImportItemStatus.unavailable) {
          notFound++;
        }
      } else if (item.status == ImportItemStatus.canRequest) {
        await requestItem(i);
        requested++;
      }
    }
    final latest = state.valueOrNull;
    if (latest == null) return;
    final parts = <String>[];
    if (requested > 0) parts.add('$requested requested');
    if (notFound > 0) parts.add('$notFound not found on Audius');
    state = AsyncData(
      latest.copyWith(
        batchRunning: false,
        message: parts.isEmpty ? 'No missing songs could be requested.' : parts.join(' • '),
      ),
    );
    if (requested > 0) _startPolling();
  }

  void _startPolling() {
    if (_pollTimer != null) return;
    _pollTimer = Timer.periodic(const Duration(seconds: 6), (_) {
      final current = state.valueOrNull;
      if (current == null || !current.hasPendingRequests) {
        _pollTimer?.cancel();
        _pollTimer = null;
        return;
      }
      refreshRequests();
    });
  }

  Future<void> refreshRequests() async {
    final current = state.valueOrNull;
    if (current == null) return;
    List<MyRequest> requests;
    try {
      requests = await ref.read(acquisitionRepositoryProvider).myRequests(limit: 100);
    } catch (_) {
      return;
    }
    final byJob = <String, MyRequest>{for (final row in requests) row.jobId: row};
    final latest = state.valueOrNull;
    if (latest == null) return;
    final items = List<ImportItem>.of(latest.items);
    var changed = false;
    for (var i = 0; i < items.length; i++) {
      final item = items[i];
      final jobId = item.jobId;
      if (jobId == null) continue;
      if (item.status != ImportItemStatus.requested && item.status != ImportItemStatus.requesting) continue;
      final row = byJob[jobId];
      if (row == null) continue;
      if (row.status == AcquisitionStatus.completed && row.song != null) {
        items[i] = item.copyWith(
          status: ImportItemStatus.ready,
          jobStatus: row.status,
          song: row.song,
          clearError: true,
        );
        changed = true;
      } else if (row.status == AcquisitionStatus.failed) {
        items[i] = item.copyWith(
          status: ImportItemStatus.failed,
          jobStatus: row.status,
          error: 'Peach could not add this track. Try again.',
        );
        changed = true;
      } else if (item.jobStatus != row.status) {
        items[i] = item.copyWith(jobStatus: row.status);
        changed = true;
      }
    }
    if (changed) state = AsyncData(latest.copyWith(items: items));
  }

  /// Saves every matched or ready song, in order, as a new playlist.
  Future<String?> saveToPlaylist() async {
    final current = state.valueOrNull;
    if (current == null) return null;
    final songs = current.items
        .where((item) => item.canSave && item.song != null)
        .map((item) => item.song!)
        .toList();
    if (songs.isEmpty) return null;
    state = AsyncData(current.copyWith(saving: true, clearMessage: true));
    try {
      final library = ref.read(libraryRepositoryProvider);
      var name = current.source?.kind == 'video'
          ? 'Peach import'
          : (current.source?.title.trim() ?? '').isEmpty
              ? 'YouTube import'
              : current.source!.title.trim();
      if (name.length > 80) name = name.substring(0, 80).trim();
      final playlistId = await library.createPlaylist(name);
      for (final song in songs) {
        await library.addSongToPlaylist(playlistId, song.id);
      }
      final latest = state.valueOrNull ?? current;
      state = AsyncData(
        latest.copyWith(
          saving: false,
          message: 'Saved ${songs.length} ${songs.length == 1 ? 'song' : 'songs'} to "$name"',
        ),
      );
      return playlistId;
    } catch (_) {
      final latest = state.valueOrNull ?? current;
      state = AsyncData(latest.copyWith(saving: false, message: 'Could not save the playlist. Try again.'));
      return null;
    }
  }

  void reset() {
    _pollTimer?.cancel();
    _pollTimer = null;
    state = const AsyncData(ImportState());
  }
}
