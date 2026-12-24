import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:peach_music/data/models/acquisition_job.dart';
import 'package:peach_music/data/models/song.dart';
import 'package:peach_music/data/repositories/acquisition_repository.dart';
import 'package:peach_music/data/repositories/catalogue_repository.dart';
import 'package:peach_music/data/repositories/playback_url_repository.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class MockSupabaseClient extends Mock implements SupabaseClient {}

class MockFunctionsClient extends Mock implements FunctionsClient {}

void main() {
  group('Song.fromRow', () {
    test('maps snake_case RPC columns including asset_ready', () {
      final song = Song.fromRow({
        'song_id': 's1',
        'title': 'Tumaini',
        'artist_name': 'Artist A',
        'album_title': 'Album A',
        'artwork_key': 'artwork/a.jpg',
        'duration_ms': 201000,
        'is_published': true,
        'asset_ready': true,
      });

      expect(song.id, 's1');
      expect(song.title, 'Tumaini');
      expect(song.artistName, 'Artist A');
      expect(song.albumTitle, 'Album A');
      expect(song.artworkKey, 'artwork/a.jpg');
      expect(song.durationMs, 201000);
      expect(song.isPublished, isTrue);
      expect(song.assetReady, isTrue);
      expect(song.isPlayable, isTrue);
    });

    test('maps PostgREST rows with embedded artists(name)', () {
      final song = Song.fromRow({
        'id': 's2',
        'title': 'Song B',
        'duration_ms': 100000,
        'primary_artist_id': 'a1',
        'artists': {'name': 'Artist B'},
      });

      expect(song.id, 's2');
      expect(song.artistName, 'Artist B');
      expect(song.primaryArtistId, 'a1');
      expect(song.isPublished, isTrue);
    });

    test('round-trips through JSON for the saved queue', () {
      const song = Song(id: 's3', title: 'Song C', artistName: 'Artist C', durationMs: 50000);
      final restored = Song.fromJson(song.toJson());
      expect(restored.id, 's3');
      expect(restored.title, 'Song C');
      expect(restored.artistName, 'Artist C');
      expect(restored.durationMs, 50000);
    });
  });

  group('AcquisitionStatus', () {
    test('every spec state parses', () {
      for (final name in [
        'pending',
        'submitted',
        'acquiring',
        'received',
        'validating',
        'processing',
        'uploading',
        'registering',
        'completed',
        'failed',
      ]) {
        expect(AcquisitionStatus.fromString(name).name, name);
      }
      expect(AcquisitionStatus.values.length, 10);
    });

    test('failed is failed and terminal; completed is terminal', () {
      expect(AcquisitionStatus.fromString('failed').isFailed, isTrue);
      expect(AcquisitionStatus.fromString('failed').isTerminal, isTrue);
      expect(AcquisitionStatus.fromString('completed').isTerminal, isTrue);
      expect(AcquisitionStatus.fromString('completed').isFailed, isFalse);
      expect(AcquisitionStatus.fromString('pending').isTerminal, isFalse);
    });

    test('unknown status throws ArgumentError', () {
      expect(() => AcquisitionStatus.fromString('exploded'), throwsArgumentError);
    });

    test('AcquisitionJob.fromRow reads metadata progress and retry fields', () {
      final job = AcquisitionJob.fromRow({
        'id': 'j1',
        'status': 'failed',
        'recording_key': 'youtube:abc',
        'error_code': 'upload_failed',
        'metadata': {'progress': 'uploading'},
        'retry_count': 1,
        'max_retries': 3,
      });
      expect(job.status, AcquisitionStatus.failed);
      expect(job.isFailed, isTrue);
      expect(job.isTerminal, isTrue);
      expect(job.progressStage, 'uploading');
      expect(job.errorCode, 'upload_failed');
      expect(job.canRetry, isTrue);
    });
  });

  group('CatalogueRepository', () {
    test('search calls search_catalogue with the right parameters', () async {
      final calls = <(String, Map<String, dynamic>)>[];
      final repo = CatalogueRepository(
        MockSupabaseClient(),
        rpc: (fn, params) async {
          calls.add((fn, params));
          return [
            {'song_id': 's1', 'title': 'Tumaini', 'artist_name': 'Artist A', 'asset_ready': true},
          ];
        },
      );

      final results = await repo.search('tumaini', limit: 10, offset: 5);

      expect(calls.length, 1);
      expect(calls.single.$1, 'search_catalogue');
      expect(calls.single.$2, {'p_query': 'tumaini', 'p_limit': 10, 'p_offset': 5});
      expect(results.single.title, 'Tumaini');
    });

    test('empty query returns [] without a network call', () async {
      var called = false;
      final repo = CatalogueRepository(
        MockSupabaseClient(),
        rpc: (fn, params) async {
          called = true;
          return [];
        },
      );

      final results = await repo.search('   ');

      expect(results, isEmpty);
      expect(called, isFalse);
    });
  });

  group('AcquisitionRepository', () {
    test('request invokes request-acquisition and maps the result', () async {
      final client = MockSupabaseClient();
      final functions = MockFunctionsClient();
      when(() => client.functions).thenReturn(functions);
      when(() => functions.invoke('request-acquisition', body: any(named: 'body'))).thenAnswer(
        (_) async => FunctionResponse(
          status: 200,
          data: {'job_id': 'j1', 'status': 'pending', 'song_id': null, 'is_new_job': true},
        ),
      );

      final repo = AcquisitionRepository(client);
      final result = await repo.request(
        recordingKey: 'youtube:abc',
        sourceUrl: 'https://www.youtube.com/watch?v=abc',
        sourceMetadata: {'title': 'Tumaini'},
      );

      expect(result.jobId, 'j1');
      expect(result.status, AcquisitionStatus.pending);
      expect(result.isNewJob, isTrue);
      verify(() => functions.invoke('request-acquisition', body: any(named: 'body'))).called(1);
    });
  });

  group('PlaybackUrlRepository', () {
    test('returns the signed URL', () async {
      final client = MockSupabaseClient();
      final functions = MockFunctionsClient();
      when(() => client.functions).thenReturn(functions);
      when(() => functions.invoke('playback-url', body: any(named: 'body'))).thenAnswer(
        (_) async => FunctionResponse(status: 200, data: {'url': 'https://r2.example/signed'}),
      );

      final repo = PlaybackUrlRepository(client);
      expect(await repo.getPlaybackUrl('s1'), 'https://r2.example/signed');
    });

    test('Edge Function 404 maps to TrackNotAvailableException', () async {
      final client = MockSupabaseClient();
      final functions = MockFunctionsClient();
      when(() => client.functions).thenReturn(functions);
      when(() => functions.invoke('playback-url', body: any(named: 'body')))
          .thenThrow(const FunctionException(status: 404, details: {'error': 'track_not_available'}));

      final repo = PlaybackUrlRepository(client);
      await expectLater(() => repo.getPlaybackUrl('s1'), throwsA(isA<TrackNotAvailableException>()));
    });
  });
}
