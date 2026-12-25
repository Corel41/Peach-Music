import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/auth/auth_controller.dart';
import '../features/auth/login_screen.dart';
import '../features/auth/signup_screen.dart';
import '../features/home/home_screen.dart';
import '../features/import/import_screen.dart';
import '../features/library/downloads_screen.dart';
import '../features/library/playlist_screen.dart';
import '../features/library/requests_screen.dart';
import '../features/library/library_screen.dart';
import '../features/player/mini_player.dart';
import '../features/player/now_playing_screen.dart';
import '../features/player/queue_sheet.dart';
import '../features/profile/profile_screen.dart';
import '../features/profile/stats_screen.dart';
import '../features/search/search_screen.dart';

/// Signed-in state used by the router redirect. Task 14 makes this provider
/// watch the auth controller.
class AuthState {
  const AuthState({this.isSignedIn = false, this.isLoading = false});

  final bool isSignedIn;
  final bool isLoading;

  AuthState copyWith({bool? isSignedIn, bool? isLoading}) => AuthState(
        isSignedIn: isSignedIn ?? this.isSignedIn,
        isLoading: isLoading ?? this.isLoading,
      );
}

final authStateProvider = Provider<AuthState>((ref) {
  final session = ref.watch(authControllerProvider).valueOrNull;
  return AuthState(isSignedIn: session != null);
});

/// Router with four bottom destinations and the secondary routes.
GoRouter createRouter(AuthState auth) {
  return GoRouter(
    initialLocation: auth.isSignedIn ? '/home' : '/login',
    redirect: (context, state) {
      final location = state.matchedLocation;
      final atAuthRoute = location == '/login' || location == '/signup';
      if (!auth.isSignedIn && !atAuthRoute) return '/login';
      if (auth.isSignedIn && atAuthRoute) return '/home';
      return null;
    },
    routes: [
      GoRoute(path: '/login', builder: (context, state) => const LoginScreen()),
      GoRoute(path: '/signup', builder: (context, state) => const SignupScreen()),
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) => AppShell(navigationShell: navigationShell),
        branches: [
          StatefulShellBranch(routes: [
            GoRoute(path: '/home', builder: (context, state) => const HomeScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/search', builder: (context, state) => const SearchScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/library', builder: (context, state) => const LibraryScreen()),
          ]),
          StatefulShellBranch(routes: [
            GoRoute(path: '/profile', builder: (context, state) => const ProfileScreen()),
          ]),
        ],
      ),
      GoRoute(path: '/now-playing', builder: (context, state) => const NowPlayingScreen()),
      GoRoute(path: '/song/:id', builder: (context, state) => _RoutePlaceholder(title: 'Song ${state.pathParameters['id']}')),
      GoRoute(path: '/playlist/:id', builder: (context, state) => PlaylistScreen(playlistId: state.pathParameters['id'] ?? '')),
      GoRoute(path: '/queue', builder: (context, state) => const QueueSheet(embedded: true)),
      GoRoute(path: '/downloads', builder: (context, state) => const DownloadsScreen()),
      GoRoute(path: '/requests', builder: (context, state) => const RequestsScreen()),
      GoRoute(path: '/stats', builder: (context, state) => const StatsScreen()),
      GoRoute(path: '/import', builder: (context, state) => const ImportScreen()),
    ],
  );
}

/// Four-destination shell with a persistent mini-player above the navigation bar.
class AppShell extends StatelessWidget {
  const AppShell({super.key, required this.navigationShell});

  final StatefulNavigationShell navigationShell;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: navigationShell,
      bottomNavigationBar: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const MiniPlayer(),
          NavigationBar(
            selectedIndex: navigationShell.currentIndex,
            onDestinationSelected: (index) => navigationShell.goBranch(
              index,
              initialLocation: index == navigationShell.currentIndex,
            ),
            destinations: const [
              NavigationDestination(
                icon: Icon(Icons.home_outlined),
                selectedIcon: Icon(Icons.home_rounded),
                label: 'Home',
              ),
              NavigationDestination(
                icon: Icon(Icons.search_rounded),
                label: 'Search',
              ),
              NavigationDestination(
                icon: Icon(Icons.library_music_outlined),
                selectedIcon: Icon(Icons.library_music_rounded),
                label: 'Library',
              ),
              NavigationDestination(
                icon: Icon(Icons.person_outline_rounded),
                selectedIcon: Icon(Icons.person_rounded),
                label: 'Profile',
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _RoutePlaceholder extends StatelessWidget {
  const _RoutePlaceholder({required this.title});

  final String title;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: Center(child: Text(title)),
    );
  }
}
