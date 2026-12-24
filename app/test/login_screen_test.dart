import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:peach_music/core/theme.dart';
import 'package:peach_music/data/models/user_preferences.dart';
import 'package:peach_music/data/repositories/profile_repository.dart';
import 'package:peach_music/features/auth/auth_controller.dart';
import 'package:peach_music/features/auth/signup_screen.dart';
import 'package:peach_music/features/profile/profile_screen.dart';

class FakeProfileRepository implements ProfileRepository {
  @override
  Future<Map<String, dynamic>?> getProfile(String userId) async =>
      {'display_name': 'User A', 'username': 'usera'};

  @override
  Future<void> updateProfile(String userId, {String? displayName, String? username, String? avatarUrl}) async {}

  @override
  Future<UserPreferences> getPreferences(String userId) async => const UserPreferences();

  @override
  Future<void> updatePreferences(String userId, UserPreferences preferences) async {}
}

void main() {
  testWidgets('signup rejects a 7-character password with a validation message', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(theme: peachTheme(), home: const SignupScreen()),
      ),
    );
    await tester.enterText(find.byKey(const Key('signup-email')), 'new@example.com');
    await tester.enterText(find.byKey(const Key('signup-password')), '1234567');
    await tester.tap(find.byKey(const Key('signup-submit')));
    await tester.pump();

    expect(find.text('Password must be at least 8 characters'), findsOneWidget);
  });

  testWidgets('signup rejects an invalid email address', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(theme: peachTheme(), home: const SignupScreen()),
      ),
    );
    await tester.enterText(find.byKey(const Key('signup-email')), 'not-an-email');
    await tester.enterText(find.byKey(const Key('signup-password')), 'password1');
    await tester.tap(find.byKey(const Key('signup-submit')));
    await tester.pump();

    expect(find.text('Enter a valid email address'), findsOneWidget);
  });

  testWidgets('profile screen shows the signed-in user display name from the repository', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          currentUserIdProvider.overrideWithValue('user-1'),
          profileRepositoryProvider.overrideWithValue(FakeProfileRepository()),
        ],
        child: MaterialApp(theme: peachTheme(), home: const ProfileScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('User A'), findsOneWidget);
    expect(find.text('@usera'), findsOneWidget);
    expect(find.text('Playback settings'), findsOneWidget);
  });
}
