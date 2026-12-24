import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'core/router.dart';
import 'core/theme.dart';

class PeachApp extends ConsumerStatefulWidget {
  const PeachApp({super.key});

  @override
  ConsumerState<PeachApp> createState() => _PeachAppState();
}

class _PeachAppState extends ConsumerState<PeachApp> {
  GoRouter? _router;
  bool? _signedIn;

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authStateProvider);
    if (_router == null || _signedIn != auth.isSignedIn) {
      _signedIn = auth.isSignedIn;
      _router = createRouter(auth);
    }
    return MaterialApp.router(
      title: 'Peach Music',
      debugShowCheckedModeBanner: false,
      theme: peachTheme(),
      routerConfig: _router,
    );
  }
}
