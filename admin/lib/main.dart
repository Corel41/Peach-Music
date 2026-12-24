import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'admin_gate.dart';
import 'admin_repository.dart';

const _peachOrange = Color(0xFFFF9B79);
const _background = Color(0xFF101014);
const _elevated = Color(0xFF24242C);

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  const url = String.fromEnvironment('SUPABASE_URL');
  const key = String.fromEnvironment('SUPABASE_ANON_KEY');
  if (url.isEmpty || key.isEmpty) {
    runApp(const _MissingConfigApp());
    return;
  }
  await Supabase.initialize(url: url, anonKey: key);
  runApp(AdminApp(repository: AdminRepository(Supabase.instance.client)));
}

class AdminApp extends StatelessWidget {
  const AdminApp({super.key, required this.repository});

  final AdminRepository repository;

  @override
  Widget build(BuildContext context) {
    const scheme = ColorScheme.dark(
      primary: _peachOrange,
      onPrimary: Color(0xFF1A100C),
      surface: _elevated,
      onSurface: Colors.white,
      error: Color(0xFFF27777),
      onError: Colors.white,
    );
    return MaterialApp(
      title: 'Peach Music Admin',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        brightness: Brightness.dark,
        colorScheme: scheme,
        scaffoldBackgroundColor: _background,
        appBarTheme: const AppBarTheme(backgroundColor: _background, foregroundColor: Colors.white),
      ),
      home: AdminGate(repository: repository),
    );
  }
}

class _MissingConfigApp extends StatelessWidget {
  const _MissingConfigApp();

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Peach Music Admin',
      theme: ThemeData(useMaterial3: true, brightness: Brightness.dark, scaffoldBackgroundColor: _background),
      home: const Scaffold(
        body: Center(
          child: Padding(
            padding: EdgeInsets.all(32),
            child: Text(
              'Build with --dart-define=SUPABASE_URL=... --dart-define=SUPABASE_ANON_KEY=... to load the admin console.',
              textAlign: TextAlign.center,
            ),
          ),
        ),
      ),
    );
  }
}
