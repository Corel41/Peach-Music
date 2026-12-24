import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

/// GoTrue client used by the auth controller. Tests override this provider.
final authClientProvider = Provider<GoTrueClient>((ref) => Supabase.instance.client.auth);

final authControllerProvider = AsyncNotifierProvider<AuthController, Session?>(
  AuthController.new,
);

/// Current signed-in user id, or null. Tests override this provider.
final currentUserIdProvider = Provider<String?>((ref) {
  final session = ref.watch(authControllerProvider).valueOrNull;
  if (session != null) return session.user.id;
  try {
    return Supabase.instance.client.auth.currentSession?.user.id;
  } catch (_) {
    return null;
  }
});

/// A user-facing auth error with a mapped message.
class AuthActionException implements Exception {
  const AuthActionException(this.message);

  final String message;

  @override
  String toString() => message;
}

String? validateEmail(String? value) {
  final email = value?.trim() ?? '';
  if (email.isEmpty) return 'Enter your email address';
  if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(email)) {
    return 'Enter a valid email address';
  }
  return null;
}

String? validatePassword(String? value) {
  final password = value ?? '';
  if (password.isEmpty) return 'Enter your password';
  if (password.length < 8) return 'Password must be at least 8 characters';
  return null;
}

/// Maps Supabase auth errors to short human messages.
String mapAuthError(Object error) {
  final message = error is AuthException ? error.message.toLowerCase() : error.toString().toLowerCase();
  if (message.contains('socket') ||
      message.contains('network') ||
      message.contains('connection') ||
      message.contains('failed host lookup') ||
      message.contains('timeout')) {
    return 'Check your connection and try again';
  }
  if (message.contains('invalid login') ||
      message.contains('invalid credentials') ||
      message.contains('invalid_grant')) {
    return 'Email or password is incorrect';
  }
  if (message.contains('already registered') || message.contains('already exists')) {
    return 'An account with this email already exists';
  }
  if (error is AuthException) return error.message;
  return 'Something went wrong. Try again.';
}

class AuthController extends AsyncNotifier<Session?> {
  GoTrueClient get _auth => ref.read(authClientProvider);

  @override
  Future<Session?> build() async {
    final subscription = _auth.onAuthStateChange.listen(
      (data) => state = AsyncData(data.session),
      onError: (Object error, StackTrace stack) => state = AsyncError(error, stack),
    );
    ref.onDispose(subscription.cancel);
    return _auth.currentSession;
  }

  Future<void> signUp(String email, String password, {String? username}) async {
    try {
      final response = await _auth.signUp(
        email: email.trim(),
        password: password,
        data: {
          if (username != null && username.trim().isNotEmpty) 'username': username.trim(),
        },
      );
      state = AsyncData(response.session);
    } catch (error) {
      throw AuthActionException(mapAuthError(error));
    }
  }

  Future<void> signIn(String email, String password) async {
    try {
      final response = await _auth.signInWithPassword(
        email: email.trim(),
        password: password,
      );
      state = AsyncData(response.session);
    } catch (error) {
      state = const AsyncData(null);
      throw AuthActionException(mapAuthError(error));
    }
  }

  Future<void> signOut() async {
    try {
      await _auth.signOut();
    } catch (_) {
      // Signing out locally is still correct when the network is down.
    }
    state = const AsyncData(null);
  }

  Future<void> resetPassword(String email) async {
    try {
      await _auth.resetPasswordForEmail(email.trim());
    } catch (error) {
      throw AuthActionException(mapAuthError(error));
    }
  }
}
