import 'package:audio_service/audio_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'app.dart';
import 'core/supabase.dart';
import 'services/audio_handler.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Open the app directly. Startup work is limited in time and never blocks
  // the first screen.
  try {
    await initSupabase().timeout(const Duration(seconds: 4));
  } catch (_) {
    // The app still opens when Supabase cannot start.
  }

  PeachAudioHandler handler;
  try {
    handler = await AudioService.init(
      builder: () => PeachAudioHandler(),
      config: const AudioServiceConfig(
        androidNotificationChannelId: 'com.peach.music.playback',
        androidNotificationChannelName: 'Peach Music',
        androidNotificationOngoing: true,
        androidStopForegroundOnPause: true,
      ),
    ).timeout(const Duration(seconds: 2));
  } catch (_) {
    // Start the player without the background service if it does not start.
    handler = PeachAudioHandler();
  }

  runApp(
    ProviderScope(
      overrides: [playbackEngineProvider.overrideWithValue(handler)],
      child: const PeachApp(),
    ),
  );
}
