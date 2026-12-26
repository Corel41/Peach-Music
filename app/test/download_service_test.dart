import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:peach_music/data/models/download.dart';
import 'package:peach_music/data/models/song.dart';
import 'package:peach_music/data/repositories/download_repository.dart';
import 'package:peach_music/services/download_service.dart';
import 'package:peach_music/services/playback_service.dart';

import 'helpers/fakes.dart';
import 'helpers/playback_fakes.dart';

class FakeDownloadPlatform implements DownloadPlatform {
  FakeDownloadPlatform({
    required this.dir,
    DownloadConnection connection = DownloadConnection.wifi,
    bool wifiOnly = true,
    String? userId = 'user-1',
  })  : connectionValue = connection,
        wifiOnlyValue = wifiOnly,
        userIdValue = userId;

  final Directory dir;
  DownloadConnection connectionValue;
  bool wifiOnlyValue;
  final String? userIdValue;

  @override
  Future<Directory> baseDirectory() async => dir;

  @override
  Future<DownloadConnection> connection() async => connectionValue;

  @override
  Future<bool> wifiOnlyPreference() async => wifiOnlyValue;

  @override
  Future<String?> userId() async => userIdValue;
}

class FakeDownloadHttpClient implements DownloadHttpClient {
  FakeDownloadHttpClient(this.source, {this.chunkSize = 64 * 1024, this.holdFirst = false});

  final Uint8List source;
  final int chunkSize;
  final bool holdFirst;
  bool acceptRanges = true;
  final List<String?> ranges = [];
  StreamController<List<int>>? firstController;
  int _calls = 0;

  @override
  Future<DownloadHttpResponse> get(String url, {String? range}) async {
    ranges.add(range);
    _calls++;
    var start = 0;
    if (range != null && range.startsWith('bytes=')) {
      start = int.tryParse(range.substring(6).replaceAll('-', '')) ?? 0;
    }
    if (start > 0 && !acceptRanges) start = 0;
    if (holdFirst && _calls == 1) {
      final controller = StreamController<List<int>>();
      firstController = controller;
      controller.add(source.sublist(0, source.length ~/ 2));
      return DownloadHttpResponse(statusCode: 200, stream: controller.stream, contentLength: source.length);
    }
    return DownloadHttpResponse(
      statusCode: start > 0 ? 206 : 200,
      stream: _chunksFrom(start),
      contentLength: source.length,
    );
  }

  Stream<List<int>> _chunksFrom(int start) async* {
    for (var i = start; i < source.length; i += chunkSize) {
      final end = i + chunkSize > source.length ? source.length : i + chunkSize;
      yield source.sublist(i, end);
    }
  }
}

class DownloadTestContext {
  DownloadTestContext({
    DownloadConnection connection = DownloadConnection.wifi,
    bool wifiOnly = true,
    bool holdFirst = false,
    bool acceptRanges = true,
  })  : dir = Directory.systemTemp.createTempSync('peach_download_test_'),
        source = Uint8List.fromList(List<int>.generate(1024 * 1024, (i) => i % 251)) {
    api = InMemoryDownloadApi();
    repository = DownloadRepository(api);
    platform = FakeDownloadPlatform(dir: dir, connection: connection, wifiOnly: wifiOnly);
    http = FakeDownloadHttpClient(source, holdFirst: holdFirst)..acceptRanges = acceptRanges;
    service = DownloadService(
      repository: repository,
      platform: platform,
      http: http,
      resolvePlaybackUrl: (songId) async => 'https://r2.example/$songId.mp3?sig=1',
    );
  }

  final Directory dir;
  final Uint8List source;
  late final InMemoryDownloadApi api;
  late final DownloadRepository repository;
  late final FakeDownloadPlatform platform;
  late final FakeDownloadHttpClient http;
  late final DownloadService service;

  Future<void> cleanUp() async {
    if (await dir.exists()) await dir.delete(recursive: true);
  }
}

const _song = Song(id: 's1', title: 'Tumaini', artistName: 'Sauti Band', durationMs: 200000);

void main() {
  test('a 1 MB download reaches 100 percent and records a completed row', () async {
    final ctx = DownloadTestContext();
    addTearDown(ctx.cleanUp);

    final result = await ctx.service.enqueue(_song, quality: 'standard');

    expect(result.status, DownloadStatus.completed);
    expect(ctx.service.progressFor('s1'), 1.0);
    expect(ctx.api.rows.single['status'], 'completed');
    expect(ctx.api.rows.single['size_bytes'], 1024 * 1024);
    final file = File(result.localPath!);
    expect(file.existsSync(), isTrue);
    expect(file.lengthSync(), 1024 * 1024);
    expect(file.path, endsWith('${result.id}.mp3'));
    expect(File('${file.path}.part').existsSync(), isFalse);
  });

  test('paused download resumes from the offset and final bytes equal the source', () async {
    final ctx = DownloadTestContext(holdFirst: true);
    addTearDown(ctx.cleanUp);

    final enqueueFuture = ctx.service.enqueue(_song);
    // Wait until the first half of the file has been written to the .part file.
    for (var i = 0; i < 50; i++) {
      final progress = ctx.service.progressFor('s1') ?? 0;
      if (progress >= 0.5) break;
      await Future<void>.delayed(const Duration(milliseconds: 5));
    }
    expect(ctx.service.progressFor('s1'), closeTo(0.5, 0.01));

    await ctx.service.pause('s1');
    final paused = await enqueueFuture;
    expect(paused.status, DownloadStatus.pending);
    expect(ctx.api.rows.single['status'], 'pending');
    final partFile = File('${ctx.dir.path}${Platform.pathSeparator}dl-1.mp3.part');
    expect(partFile.lengthSync(), 512 * 1024);

    final resumed = await ctx.service.resume(_song);

    expect(ctx.http.ranges, [null, 'bytes=${512 * 1024}-']);
    expect(resumed.status, DownloadStatus.completed);
    final file = File(resumed.localPath!);
    expect(file.existsSync(), isTrue);
    expect(file.readAsBytesSync(), ctx.source);
    expect(ctx.service.progressFor('s1'), 1.0);
  });

  test('resume restarts when the server ignores the Range header', () async {
    final ctx = DownloadTestContext(holdFirst: true, acceptRanges: false);
    addTearDown(ctx.cleanUp);

    final enqueueFuture = ctx.service.enqueue(_song);
    for (var i = 0; i < 50; i++) {
      if ((ctx.service.progressFor('s1') ?? 0) >= 0.5) break;
      await Future<void>.delayed(const Duration(milliseconds: 5));
    }
    await ctx.service.pause('s1');
    await enqueueFuture;

    final resumed = await ctx.service.resume(_song);

    expect(resumed.status, DownloadStatus.completed);
    expect(File(resumed.localPath!).readAsBytesSync(), ctx.source);
  });

  test('Wi-Fi-only on mobile fails with a clear message and leaves the row pending', () async {
    final ctx = DownloadTestContext(connection: DownloadConnection.mobile, wifiOnly: true);
    addTearDown(ctx.cleanUp);

    await expectLater(
      () => ctx.service.enqueue(_song),
      throwsA(isA<DownloadException>().having((e) => e.message, 'message', contains('Wi-Fi'))),
    );

    expect(ctx.http.ranges, isEmpty);
    expect(ctx.api.rows.single['status'], 'pending');
    expect(ctx.api.rows.single['local_path'], isNull);
  });

  test('mobile download works when Wi-Fi-only is off', () async {
    final ctx = DownloadTestContext(connection: DownloadConnection.mobile, wifiOnly: false);
    addTearDown(ctx.cleanUp);

    final result = await ctx.service.enqueue(_song);

    expect(result.status, DownloadStatus.completed);
  });

  test('an MP3 asset quality option does not contain the word lossless', () {
    final options = downloadQualityOptions(isLossless: false, storedQuality: 'standard');
    expect(options, isNotEmpty);
    for (final option in options) {
      expect(option.toLowerCase().contains('lossless'), isFalse);
    }
    expect(downloadQualityNote(isLossless: false).toLowerCase(), contains('stored source'));
  });

  test('a lossless source offers an original choice', () {
    final options = downloadQualityOptions(isLossless: true, storedQuality: 'original');
    expect(options.first.toLowerCase(), contains('lossless'));
  });

  test('removeDownload deletes the file and the row', () async {
    final ctx = DownloadTestContext();
    addTearDown(ctx.cleanUp);
    final result = await ctx.service.enqueue(_song);
    final file = File(result.localPath!);
    expect(file.existsSync(), isTrue);

    await ctx.service.removeDownload(result.id);

    expect(file.existsSync(), isFalse);
    expect(ctx.api.rows, isEmpty);
  });

  test('offline playback picks the local path and does not call playback-url', () async {
    final downloadApi = InMemoryDownloadApi();
    await downloadApi.upsertDownload({
      'user_id': 'user-1',
      'song_id': 's1',
      'status': 'completed',
      'local_path': '/tmp/peach_music/s1.mp3',
      'size_bytes': 1024,
    });
    final harness = PlaybackHarness(
      downloadRepository: DownloadRepository(downloadApi),
      offline: true,
    );
    addTearDown(harness.dispose);
    harness.container.read(playbackControllerProvider);

    await harness.controller.playSong(songA);

    expect(harness.urlRepository.calls, isEmpty);
    expect(harness.engine.loadedUrls.single, Uri.file('/tmp/peach_music/s1.mp3').toString());
    expect(harness.state.currentSong?.id, 's1');
    expect(harness.state.isPlaying, isTrue);
  });

  test('online playback uses playback-url and not the local file', () async {
    final downloadApi = InMemoryDownloadApi();
    await downloadApi.upsertDownload({
      'user_id': 'user-1',
      'song_id': 's1',
      'status': 'completed',
      'local_path': '/tmp/peach_music/s1.mp3',
      'size_bytes': 1024,
    });
    final harness = PlaybackHarness(downloadRepository: DownloadRepository(downloadApi));
    addTearDown(harness.dispose);
    harness.container.read(playbackControllerProvider);

    await harness.controller.playSong(songA);

    expect(harness.urlRepository.calls, ['s1']);
    expect(harness.engine.loadedUrls.single, 'https://r2.example/s1');
  });
}
