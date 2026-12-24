import 'dart:async';
import 'dart:io';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:path_provider/path_provider.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../data/models/download.dart';
import '../data/models/song.dart';
import '../data/repositories/download_repository.dart';
import '../data/repositories/library_repository.dart';
import '../data/repositories/playback_url_repository.dart';

class DownloadException implements Exception {
  const DownloadException(this.message);

  final String message;

  @override
  String toString() => message;
}

/// Quality choices shown before a download. "lossless" is offered only for a
/// lossless source asset; an MP3 source is always the stored lossy file.
List<String> downloadQualityOptions({required bool isLossless, required String storedQuality}) {
  final stored = switch (storedQuality) {
    'data_saver' => 'data saver',
    'standard' => 'standard',
    'high' => 'high',
    'original' => 'high',
    _ => storedQuality,
  };
  if (isLossless) {
    return ['Original (lossless, stored source)', 'Standard'];
  }
  return ['Stored source ($stored)'];
}

/// Human note for the download quality dialog and download rows.
String downloadQualityNote({required bool isLossless}) {
  return isLossless
      ? 'This source is lossless. The download keeps the stored source.'
      : 'Download uses the stored source. Only lossless sources offer an original download.';
}

enum DownloadConnection { wifi, mobile, none }

/// Device services needed by downloads: folder, connection and preferences.
abstract class DownloadPlatform {
  Future<Directory> baseDirectory();

  Future<DownloadConnection> connection();

  Future<bool> wifiOnlyPreference();

  Future<String?> userId();
}

class DeviceDownloadPlatform implements DownloadPlatform {
  DeviceDownloadPlatform(this._client, this._connectivity);

  final SupabaseClient _client;
  final Connectivity _connectivity;

  @override
  Future<Directory> baseDirectory() async {
    final docs = await getApplicationDocumentsDirectory();
    final dir = Directory('${docs.path}${Platform.pathSeparator}peach_music');
    if (!await dir.exists()) await dir.create(recursive: true);
    return dir;
  }

  @override
  Future<DownloadConnection> connection() async {
    final results = await _connectivity.checkConnectivity();
    if (results.contains(ConnectivityResult.wifi) || results.contains(ConnectivityResult.ethernet)) {
      return DownloadConnection.wifi;
    }
    if (results.contains(ConnectivityResult.mobile)) return DownloadConnection.mobile;
    return DownloadConnection.none;
  }

  @override
  Future<bool> wifiOnlyPreference() async {
    final userId = _client.auth.currentUser?.id;
    if (userId == null) return true;
    try {
      final row = await _client
          .from('user_preferences')
          .select('downloads_wifi_only')
          .eq('user_id', userId)
          .maybeSingle();
      return (row?['downloads_wifi_only'] as bool?) ?? true;
    } catch (_) {
      return true;
    }
  }

  @override
  Future<String?> userId() async => _client.auth.currentUser?.id;
}

class DownloadHttpResponse {
  const DownloadHttpResponse({
    required this.statusCode,
    required this.stream,
    this.contentLength,
  });

  final int statusCode;
  final Stream<List<int>> stream;

  /// Total size of the whole file when known (Content-Length for 200 or the
  /// total from Content-Range for 206).
  final int? contentLength;
}

abstract class DownloadHttpClient {
  Future<DownloadHttpResponse> get(String url, {String? range});
}

class DioDownloadHttpClient implements DownloadHttpClient {
  DioDownloadHttpClient([Dio? dio]) : _dio = dio ?? Dio();

  final Dio _dio;

  @override
  Future<DownloadHttpResponse> get(String url, {String? range}) async {
    final response = await _dio.get<ResponseBody>(
      url,
      options: Options(
        responseType: ResponseType.stream,
        followRedirects: true,
        headers: {
          if (range != null) 'Range': range,
          'Accept-Encoding': 'identity',
        },
        validateStatus: (status) => status != null && status < 400,
      ),
    );
    final body = response.data;
    if (body == null) throw const DownloadException('The server returned an empty file');
    final headers = response.headers.map;
    final contentRange = headers['content-range']?.first;
    int? total;
    if (contentRange != null && contentRange.contains('/')) {
      total = int.tryParse(contentRange.split('/').last);
    }
    total ??= int.tryParse(headers['content-length']?.first ?? '');
    return DownloadHttpResponse(
      statusCode: response.statusCode ?? 200,
      stream: body.stream,
      contentLength: total,
    );
  }
}

typedef OfflineCheck = Future<bool> Function();

/// True when the device has no usable connection. Overridable in tests.
final offlineCheckProvider = Provider<OfflineCheck>((ref) => () async {
      try {
        final results = await Connectivity().checkConnectivity();
        return results.isEmpty || results.every((result) => result == ConnectivityResult.none);
      } catch (_) {
        return false;
      }
    });

final downloadServiceProvider = Provider<DownloadService>((ref) {
  return DownloadService(
    repository: ref.read(downloadRepositoryProvider),
    platform: DeviceDownloadPlatform(Supabase.instance.client, Connectivity()),
    http: DioDownloadHttpClient(),
    resolvePlaybackUrl: (songId) => ref.read(playbackUrlRepositoryProvider).getPlaybackUrl(songId),
    library: ref.read(libraryRepositoryProvider),
  );
});

class _ActiveDownload {
  _ActiveDownload({required this.song, required this.rowId});

  final Song song;
  final String rowId;
  StreamSubscription<List<int>>? subscription;
  Completer<void>? loopCompleter;
  final Completer<void> stopped = Completer<void>();
  bool paused = false;
  bool cancelled = false;
  int? expectedTotal;

  Future<void> interrupt() async {
    await subscription?.cancel();
    final completer = loopCompleter;
    if (completer != null && !completer.isCompleted) completer.complete();
  }
}

/// Downloads songs to app-private storage with pause/resume (HTTP Range) and
/// cancel. Rows live in public.downloads; files live under
/// ${appDocuments}/peach_music/{downloadId}.{ext}.
class DownloadService {
  DownloadService({
    required DownloadRepository repository,
    required DownloadPlatform platform,
    required DownloadHttpClient http,
    required Future<String> Function(String songId) resolvePlaybackUrl,
    LibraryRepository? library,
  })  : _repository = repository,
        _platform = platform,
        _http = http,
        _resolvePlaybackUrl = resolvePlaybackUrl,
        _library = library;

  final DownloadRepository _repository;
  final DownloadPlatform _platform;
  final DownloadHttpClient _http;
  final Future<String> Function(String songId) _resolvePlaybackUrl;
  final LibraryRepository? _library;

  final Map<String, double> _progress = {};
  final Map<String, _ActiveDownload> _active = {};
  final StreamController<void> _changes = StreamController<void>.broadcast();

  /// Fires on status and progress changes so screens can refresh.
  Stream<void> get changes => _changes.stream;

  double? progressFor(String songId) => _progress[songId];

  bool isPaused(String songId) => _active[songId]?.paused ?? false;

  bool isActive(String songId) => _active.containsKey(songId);

  void _notify() {
    if (!_changes.isClosed) _changes.add(null);
  }

  Future<String> _requireUserId() async {
    final userId = await _platform.userId() ?? await _repository.currentUserId();
    if (userId == null) throw const DownloadException('Sign in to download songs');
    return userId;
  }

  /// Checks the Wi-Fi-only rule before any bytes move. When the download must
  /// wait, the row is stored as `pending` so it can be retried later.
  Future<void> _checkConnection({required String userId, required Song song, String? quality}) async {
    final connection = await _platform.connection();
    final wifiOnly = await _platform.wifiOnlyPreference();
    if (connection == DownloadConnection.none) {
      await _repository.upsert(
        userId: userId,
        songId: song.id,
        quality: quality,
        status: DownloadStatus.pending,
      );
      _notify();
      throw const DownloadException('You are offline. Connect to the internet to download.');
    }
    if (wifiOnly && connection != DownloadConnection.wifi) {
      await _repository.upsert(
        userId: userId,
        songId: song.id,
        quality: quality,
        status: DownloadStatus.pending,
      );
      _notify();
      throw const DownloadException(
        'Downloads wait for Wi-Fi. Connect to Wi-Fi or turn off "Download only on Wi-Fi" in Profile.',
      );
    }
  }

  /// Starts a new download: pending -> downloading -> completed, failed or
  /// pending when paused or cancelled.
  Future<Download> enqueue(Song song, {String? quality}) async {
    final userId = await _requireUserId();
    await _checkConnection(userId: userId, song: song, quality: quality);
    final row = await _repository.upsert(
      userId: userId,
      songId: song.id,
      quality: quality ?? 'standard',
      status: DownloadStatus.downloading,
      resetLocalFile: true,
    );
    _notify();
    return _download(song: song, row: row);
  }

  /// Continues a paused or failed download from the partial file size.
  Future<Download> resume(Song song) async {
    final userId = await _requireUserId();
    final existing = await _repository.findForSong(song.id);
    if (existing == null) throw const DownloadException('There is no download to resume.');
    await _checkConnection(userId: userId, song: song, quality: existing.quality);
    final row = await _repository.update(existing.id, status: DownloadStatus.downloading);
    _notify();
    return _download(song: song, row: row);
  }

  Future<void> pause(String songId) async {
    final active = _active[songId];
    if (active == null || active.paused) return;
    active.paused = true;
    await active.interrupt();
    await active.stopped.future;
  }

  Future<void> cancelDownload(String songId) async {
    final active = _active[songId];
    if (active != null) {
      active.cancelled = true;
      await active.interrupt();
      await active.stopped.future;
      return;
    }
    final existing = await _repository.findForSong(songId);
    if (existing == null) return;
    await _repository.update(existing.id, status: DownloadStatus.removed);
    _notify();
  }

  Future<Download> _download({required Song song, required Download row}) async {
    final active = _ActiveDownload(song: song, rowId: row.id);
    _active[song.id] = active;
    File? partFile;
    File? finalFile;
    IOSink? sink;
    try {
      final url = await _resolvePlaybackUrl(song.id);
      final baseDir = await _platform.baseDirectory();
      final ext = _extensionFrom(url, row.quality);
      finalFile = File('${baseDir.path}${Platform.pathSeparator}${row.id}.$ext');
      partFile = File('${finalFile.path}.part');

      var offset = await partFile.exists() ? await partFile.length() : 0;
      if (active.paused || active.cancelled) {
        offset = offset;
      }
      final response = await _http.get(url, range: offset > 0 ? 'bytes=$offset-' : null);
      if (offset > 0 && response.statusCode != 206) {
        // The server ignored the Range header: start again from zero.
        offset = 0;
      }
      sink = partFile.openWrite(mode: offset > 0 ? FileMode.append : FileMode.write);
      var received = offset;
      final total = response.contentLength ?? active.expectedTotal ?? 0;
      if (total > 0) active.expectedTotal = total;
      final loopCompleter = Completer<void>();
      active.loopCompleter = loopCompleter;
      var lastNotify = 0;
      StreamSubscription<List<int>>? subscription;
      subscription = response.stream.listen(
        (chunk) {
          if (active.paused || active.cancelled) return;
          sink!.add(chunk);
          received += chunk.length;
          if (total > 0) {
            _progress[song.id] = (received / total).clamp(0.0, 1.0);
            final now = DateTime.now().millisecondsSinceEpoch;
            if (now - lastNotify > 100) {
              lastNotify = now;
              _notify();
            }
          }
        },
        onError: (Object error, StackTrace stack) {
          if (!loopCompleter.isCompleted) loopCompleter.completeError(error);
        },
        onDone: () {
          if (!loopCompleter.isCompleted) loopCompleter.complete();
        },
        cancelOnError: true,
      );
      active.subscription = subscription;

      await loopCompleter.future;
      await sink.flush();
      await sink.close();
      sink = null;

      if (active.cancelled) {
        await _deleteQuietly(partFile);
        await _repository.update(row.id, status: DownloadStatus.removed);
        _progress.remove(song.id);
        return row.copyWith(status: DownloadStatus.removed);
      }

      if (active.paused) {
        // Keep the partial file; the next resume asks for the remaining bytes.
        await _repository.update(row.id, status: DownloadStatus.pending);
        _notify();
        return row.copyWith(status: DownloadStatus.pending);
      }

      final written = await partFile.length();
      if (total > 0 && written != total) {
        await _repository.update(row.id, status: DownloadStatus.failed);
        _progress.remove(song.id);
        _notify();
        return row.copyWith(status: DownloadStatus.failed);
      }
      if (await finalFile.exists()) await finalFile.delete();
      await partFile.rename(finalFile.path);
      _progress[song.id] = 1.0;
      final completed = await _repository.update(
        row.id,
        status: DownloadStatus.completed,
        localPath: finalFile.path,
        sizeBytes: written,
      );
      _notify();
      return completed;
    } catch (_) {
      await sink?.close();
      _progress.remove(song.id);
      try {
        await _repository.update(row.id, status: DownloadStatus.failed);
      } catch (_) {
        // The row may already be gone.
      }
      _notify();
      final current = await _repository.getById(row.id);
      return current ?? row.copyWith(status: DownloadStatus.failed);
    } finally {
      _active.remove(song.id);
      if (!active.stopped.isCompleted) active.stopped.complete();
    }
  }

  String _extensionFrom(String url, String? quality) {
    final path = Uri.tryParse(url)?.path.toLowerCase() ?? '';
    for (final ext in const ['mp3', 'm4a', 'flac', 'ogg', 'opus', 'wav', 'mp4']) {
      if (path.endsWith('.$ext')) return ext;
    }
    return 'mp3';
  }

  Future<void> _deleteQuietly(File file) async {
    try {
      if (await file.exists()) await file.delete();
    } catch (_) {
      // Nothing else to do.
    }
  }

  /// Deletes the local file and the downloads row.
  Future<void> removeDownload(String id) async {
    final download = await _repository.getById(id);
    if (download == null) return;
    final path = download.localPath;
    if (path != null && path.isNotEmpty) {
      await _deleteQuietly(File(path));
      await _deleteQuietly(File('$path.part'));
    }
    await _repository.deleteRow(id);
    _notify();
  }

  /// Deletes completed downloads and their files. When [exceptFavorites] is
  /// true, favourited songs stay on the device.
  Future<void> clearAll({bool exceptFavorites = false}) async {
    final userId = await _requireUserId();
    final rows = await _repository.listForUser(userId);
    Set<String> favorites = const {};
    if (exceptFavorites && _library != null) {
      try {
        favorites = (await _library.listFavorites(FavoriteType.song)).map((song) => song.id).toSet();
      } catch (_) {
        favorites = const {};
      }
    }
    for (final download in rows) {
      if (download.status == DownloadStatus.removed) continue;
      if (exceptFavorites && favorites.contains(download.songId)) continue;
      if (download.isActive) continue;
      await removeDownload(download.id);
    }
  }
}
