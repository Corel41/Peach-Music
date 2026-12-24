import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:dio/dio.dart';
import 'package:go_router/go_router.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'core/router.dart';
import 'core/theme.dart';
import 'services/update_checker.dart';

final _scaffoldMessengerKey = GlobalKey<ScaffoldMessengerState>();

class PeachApp extends ConsumerStatefulWidget {
  const PeachApp({super.key});

  @override
  ConsumerState<PeachApp> createState() => _PeachAppState();
}

class _PeachAppState extends ConsumerState<PeachApp> {
  GoRouter? _router;
  bool? _signedIn;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _checkForUpdates());
  }

  Future<void> _checkForUpdates() async {
    final prefs = await SharedPreferences.getInstance();
    final lastChecked = prefs.getString('last_checked_version');

    final pkgInfo = await PackageInfo.fromPlatform();
    final currentVersion = pkgInfo.version;

    if (currentVersion == lastChecked) return;

    final result = await checkForUpdate(
      dio: Dio(),
      prefs: prefs,
      currentVersion: currentVersion,
    );

    if (result.result == UpdateCheckResult.updateAvailable && result.info != null) {
      final info = result.info!;
      await prefs.setBool('update_available', true);
      _scaffoldMessengerKey.currentState?.showSnackBar(
        SnackBar(
          content: Text('Update available: ${info.version}'),
          action: SnackBarAction(
            label: 'Details',
            onPressed: () {
              // Could navigate to release page later.
            },
          ),
        ),
      );
    }
  }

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
      scaffoldMessengerKey: _scaffoldMessengerKey,
    );
  }
}