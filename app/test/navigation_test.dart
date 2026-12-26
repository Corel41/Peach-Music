import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:peach_music/app.dart';
import 'package:peach_music/core/router.dart';
import 'package:peach_music/services/audio_handler.dart';

import 'helpers/fakes.dart';

void main() {
  testWidgets('signed-out user lands on the login route', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [authStateProvider.overrideWithValue(const AuthState(isSignedIn: false))],
        child: const PeachApp(),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Sign in'), findsWidgets);
    expect(find.byType(NavigationBar), findsNothing);
  });

  testWidgets('signed-in user sees four destinations and no mini-player when idle', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authStateProvider.overrideWithValue(const AuthState(isSignedIn: true)),
          playbackEngineProvider.overrideWithValue(FakePlaybackEngine()),
        ],
        child: const PeachApp(),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(NavigationBar), findsOneWidget);
    final bar = tester.widget<NavigationBar>(find.byType(NavigationBar));
    expect(bar.destinations.length, 4);
    expect(find.text('Home'), findsWidgets);
    expect(find.text('Search'), findsWidgets);
    expect(find.text('Library'), findsWidgets);
    expect(find.text('Profile'), findsWidgets);
    expect(find.byKey(const Key('mini-player')), findsNothing);
  });

  testWidgets('router redirects a signed-in user away from login', (tester) async {
    final router = createRouter(const AuthState(isSignedIn: true));
    router.go('/login');
    await tester.pumpWidget(
      ProviderScope(
        overrides: [playbackEngineProvider.overrideWithValue(FakePlaybackEngine())],
        child: MaterialApp.router(routerConfig: createRouter(const AuthState(isSignedIn: true))),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byType(NavigationBar), findsOneWidget);
  });
}
