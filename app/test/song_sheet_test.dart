import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:peach_music/core/theme.dart';
import 'package:peach_music/data/models/acquisition_job.dart';
import 'package:peach_music/data/models/song.dart';
import 'package:peach_music/data/repositories/acquisition_repository.dart';
import 'package:peach_music/features/song/acquisition_progress.dart';
import 'package:peach_music/features/song/song_sheet.dart';

class MockAcquisitionRepository extends Mock implements AcquisitionRepository {}

void main() {
  test('the progress labels cover all ten states', () {
    expect(acquisitionLabelFor(AcquisitionStatus.pending), 'Finding music');
    expect(acquisitionLabelFor(AcquisitionStatus.submitted), 'Finding music');
    expect(acquisitionLabelFor(AcquisitionStatus.acquiring), 'Preparing audio');
    expect(acquisitionLabelFor(AcquisitionStatus.received), 'Preparing audio');
    expect(acquisitionLabelFor(AcquisitionStatus.validating), 'Preparing audio');
    expect(acquisitionLabelFor(AcquisitionStatus.processing), 'Preparing audio');
    expect(acquisitionLabelFor(AcquisitionStatus.uploading), 'Adding to library');
    expect(acquisitionLabelFor(AcquisitionStatus.registering), 'Adding to library');
    expect(acquisitionLabelFor(AcquisitionStatus.completed), 'Ready to play');
    expect(acquisitionLabelFor(AcquisitionStatus.failed), 'Could not get this track');
  });

  test('every state string maps to a label', () {
    for (final status in AcquisitionStatus.values) {
      expect(acquisitionLabelFor(AcquisitionStatus.fromString(status.name)), isNotEmpty);
    }
  });

  testWidgets('acquisition button is disabled with a reason when no provider is configured', (tester) async {
    const song = Song(id: 'discovery:x', title: 'Tumaini', artistName: 'Sauti Band', isPublished: false, assetReady: false);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [acquisitionProviderConfiguredProvider.overrideWithValue(false)],
        child: MaterialApp(
          theme: peachTheme(),
          home: Scaffold(
            body: SongSheet(
              song: song,
              recordingKey: 'key-1',
              sourceUrl: 'https://audius.co/track/1',
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Not in the catalogue yet'), findsOneWidget);
    expect(find.text('Adding new tracks is not available right now.'), findsOneWidget);
    final button = tester.widget<FilledButton>(find.byKey(const Key('song-find')));
    expect(button.onPressed, isNull);
  });

  testWidgets('pressing Retry after a failed job re-invokes request with the same recording key', (tester) async {
    final repository = MockAcquisitionRepository();
    final requestKeys = <String>[];
    final job = AcquisitionJob(
      id: 'job-1',
      status: AcquisitionStatus.failed,
      recordingKey: 'key-1',
      errorCode: 'provider_unavailable',
    );
    when(() => repository.request(
          recordingKey: any(named: 'recordingKey'),
          sourceUrl: any(named: 'sourceUrl'),
          sourceMetadata: any(named: 'sourceMetadata'),
        )).thenAnswer((invocation) async {
      requestKeys.add(invocation.namedArguments[#recordingKey] as String);
      return const AcquisitionRequestResult(jobId: 'job-1', status: AcquisitionStatus.failed);
    });
    when(() => repository.watchJob('job-1')).thenAnswer((_) => Stream<AcquisitionJob>.value(job));

    const song = Song(id: 'discovery:key-1', title: 'Tumaini', artistName: 'Sauti Band', isPublished: false, assetReady: false);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          acquisitionProviderConfiguredProvider.overrideWithValue(true),
          acquisitionRepositoryProvider.overrideWithValue(repository),
        ],
        child: MaterialApp(
          theme: peachTheme(),
          home: Scaffold(
            body: SongSheet(
              song: song,
              recordingKey: 'key-1',
              sourceUrl: 'https://audius.co/track/1',
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('song-find')));
    await tester.pumpAndSettle();
    expect(requestKeys, ['key-1']);
    expect(find.text('Could not get this track'), findsOneWidget);

    await tester.tap(find.byKey(const Key('acquisition-retry')));
    await tester.pumpAndSettle();
    expect(requestKeys, ['key-1', 'key-1']);
  });

  testWidgets('a playable catalogue song shows the Play button', (tester) async {
    const song = Song(id: 's1', title: 'Tumaini', artistName: 'Sauti Band', durationMs: 200000);
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          theme: peachTheme(),
          home: const Scaffold(body: SongSheet(song: song)),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('song-play')), findsOneWidget);
    expect(find.text('Not in the catalogue yet'), findsNothing);
  });
}
