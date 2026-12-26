import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:peach_music/features/auth/auth_controller.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class MockGoTrueClient extends Mock implements GoTrueClient {}

class FakeSession extends Fake implements Session {}

class FakeUser extends Fake implements User {}

void main() {
  late MockGoTrueClient client;

  setUp(() {
    client = MockGoTrueClient();
    when(() => client.onAuthStateChange).thenAnswer((_) => const Stream<AuthState>.empty());
    when(() => client.currentSession).thenReturn(null);
  });

  ProviderContainer makeContainer() {
    final container = ProviderContainer(
      overrides: [authClientProvider.overrideWithValue(client)],
    );
    addTearDown(container.dispose);
    return container;
  }

  test('wrong credentials give the mapped message and stay unauthenticated', () async {
    when(() => client.signInWithPassword(email: 'a@example.com', password: 'wrongpassword'))
        .thenThrow(AuthException('Invalid login credentials', statusCode: '400'));
    final container = makeContainer();
    final notifier = container.read(authControllerProvider.notifier);
    await container.read(authControllerProvider.future);

    Object? caught;
    try {
      await notifier.signIn('a@example.com', 'wrongpassword');
    } catch (error) {
      caught = error;
    }

    expect(caught, isA<AuthActionException>());
    expect(caught.toString(), 'Email or password is incorrect');
    expect(container.read(authControllerProvider).valueOrNull, isNull);
  });

  test('network failure gives the connection message', () async {
    when(() => client.signInWithPassword(email: 'a@example.com', password: 'password1'))
        .thenThrow(AuthException('SocketException: Failed host lookup'));
    final container = makeContainer();
    final notifier = container.read(authControllerProvider.notifier);
    await container.read(authControllerProvider.future);

    await expectLater(
      () => notifier.signIn('a@example.com', 'password1'),
      throwsA(predicate((e) => e.toString() == 'Check your connection and try again')),
    );
  });

  test('valid sign-in sets the session', () async {
    final session = FakeSession();
    when(() => client.signInWithPassword(email: 'a@example.com', password: 'password1'))
        .thenAnswer((_) async => AuthResponse(session: session, user: FakeUser()));
    final container = makeContainer();
    final notifier = container.read(authControllerProvider.notifier);
    await container.read(authControllerProvider.future);

    await notifier.signIn('a@example.com', 'password1');

    expect(container.read(authControllerProvider).valueOrNull, same(session));
  });

  test('sign out clears the session', () async {
    final session = FakeSession();
    when(() => client.signInWithPassword(email: 'a@example.com', password: 'password1'))
        .thenAnswer((_) async => AuthResponse(session: session, user: FakeUser()));
    when(() => client.signOut()).thenAnswer((_) async {});
    final container = makeContainer();
    final notifier = container.read(authControllerProvider.notifier);
    await container.read(authControllerProvider.future);
    await notifier.signIn('a@example.com', 'password1');

    await notifier.signOut();

    expect(container.read(authControllerProvider).valueOrNull, isNull);
  });

  test('password validation requires at least 8 characters', () {
    expect(validatePassword('1234567'), 'Password must be at least 8 characters');
    expect(validatePassword('12345678'), isNull);
    expect(validateEmail('not-an-email'), 'Enter a valid email address');
    expect(validateEmail('a@example.com'), isNull);
  });
}
