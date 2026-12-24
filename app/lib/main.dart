import 'package:audio_service/audio_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'app.dart';
import 'core/supabase.dart';
import 'services/audio_handler.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await initSupabase();
  final handler = await AudioService.init(
    builder: () => PeachAudioHandler(),
    config: const AudioServiceConfig(
      androidNotificationChannelId: 'com.peach.music.playback',
      androidNotificationChannelName: 'Peach Music',
      androidNotificationOngoing: true,
      androidStopForegroundOnPause: true,
    ),
  );
  runApp(
    ProviderScope(
      overrides: [playbackEngineProvider.overrideWithValue(handler)],
      child: const PeachApp(),
    ),
  );
}
