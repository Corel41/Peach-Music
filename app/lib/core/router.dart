import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/home/home_screen.dart';
import '../features/library/library_screen.dart';
import '../features/player/mini_player.dart';
import '../features/profile/profile_screen.dart';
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

final authStateProvider = Provider<AuthState>((ref) => const AuthState(isSignedIn: false));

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
      GoRoute(path: '/login', builder: (context, state) => const _AuthPlaceholder(title: 'Sign in')),
      GoRoute(path: '/signup', builder: (context, state) => const _AuthPlaceholder(title: 'Create account')),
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
      GoRoute(path: '/now-playing', builder: (context, state) => const _RoutePlaceholder(title: 'Now playing')),
      GoRoute(path: '/song/:id', builder: (context, state) => _RoutePlaceholder(title: 'Song ${state.pathParameters['id']}')),
      GoRoute(path: '/playlist/:id', builder: (context, state) => _RoutePlaceholder(title: 'Playlist ${state.pathParameters['id']}')),
      GoRoute(path: '/queue', builder: (context, state) => const _RoutePlaceholder(title: 'Queue')),
      GoRoute(path: '/downloads', builder: (context, state) => const _RoutePlaceholder(title: 'Downloads')),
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

class _AuthPlaceholder extends StatelessWidget {
  const _AuthPlaceholder({required this.title});

  final String title;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(child: Text(title, style: Theme.of(context).textTheme.headlineSmall)),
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
