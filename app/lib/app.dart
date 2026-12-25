import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:dio/dio.dart';
import 'package:go_router/go_router.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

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
    try {
      final prefs = await SharedPreferences.getInstance();
      final pkgInfo = await PackageInfo.fromPlatform();

      final result = await checkForUpdate(
        dio: Dio(),
        currentVersion: pkgInfo.version,
      );

      if (result.result == UpdateCheckResult.updateAvailable && result.info != null) {
        final info = result.info!;
        await prefs.setString('available_update_version', info.version);
        final messenger = _scaffoldMessengerKey.currentState;
        messenger?.hideCurrentSnackBar();
        messenger?.showSnackBar(
          SnackBar(
            duration: const Duration(seconds: 12),
            content: Text('Update available: ${info.version}'),
            action: SnackBarAction(
              label: 'Get it',
              onPressed: () => _openRelease(info),
            ),
          ),
        );
      }
    } catch (_) {
      // An update check must never stop the app from opening.
    }
  }

  Future<void> _openRelease(ReleaseInfo info) async {
    final url = (info.apkUrl != null && info.apkUrl!.isNotEmpty) ? info.apkUrl! : info.url;
    var opened = false;
    try {
      opened = await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
    } catch (_) {
      opened = false;
    }
    if (!opened) {
      _scaffoldMessengerKey.currentState?.showSnackBar(
        SnackBar(content: Text('Open this link to update: ${info.url}')),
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
