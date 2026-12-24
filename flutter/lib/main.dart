import 'dart:async';

import 'package:flutter/material.dart';

import 'data.dart';
import 'player.dart';
import 'now_playing.dart';
import 'screens/home.dart';
import 'screens/search.dart';
import 'screens/library.dart';
import 'screens/profile.dart';
import 'widgets/mini_player.dart';

void main() {
  runApp(const PeachMusicApp());
}

class PeachMusicApp extends StatefulWidget {
  const PeachMusicApp({super.key});

  @override
  State<PeachMusicApp> createState() => _PeachMusicAppState();
}

class _PeachMusicAppState extends State<PeachMusicApp> {
  final _player = PlayerModel(tracks);
  int _index = 0;
  bool _nowPlayingOpen = false;
  Timer? _ticker;

  @override
  void initState() {
    super.initState();
    // Simulated playback progress for the UI (real audio uses just_audio in the live app).
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) => _player.tick());
  }

  @override
  void dispose() {
    _ticker?.cancel();
    _player.dispose();
    super.dispose();
  }

  void _openNowPlaying() => setState(() => _nowPlayingOpen = true);
  void _closeNowPlaying() => setState(() => _nowPlayingOpen = false);

  Widget _screen() {
    switch (_index) {
      case 0:
        return HomeScreen(player: _player);
      case 1:
        return SearchScreen(player: _player);
      case 2:
        return LibraryScreen(player: _player);
      default:
        return const ProfileScreen();
    }
  }

  Widget _miniPlayerSlot() {
    // Always rendered; collapses to zero height until a track is loaded.
    return ListenableBuilder(
      animation: _player,
      builder: (_, __) {
        final has = _player.current != null;
        return AnimatedContainer(
          duration: const Duration(milliseconds: 250),
          height: has ? 84 : 0,
          padding: EdgeInsets.only(top: has ? 8 : 0),
          child: has
              ? MiniPlayer(player: _player, onTap: _openNowPlaying)
              : const SizedBox(),
        );
      },
    );
  }

  Widget _overlaySlot() {
    return ListenableBuilder(
      animation: _player,
      builder: (_, __) => (_nowPlayingOpen && _player.current != null)
          ? NowPlaying(player: _player, onClose: _closeNowPlaying)
          : const SizedBox(),
    );
  }

  static const _tabs = [
    _TabSpec(Icons.home_outlined, Icons.home, 'Home'),
    _TabSpec(Icons.search, Icons.search, 'Search'),
    _TabSpec(Icons.library_music_outlined, Icons.library_music, 'Library'),
    _TabSpec(Icons.person_outline, Icons.person, 'Profile'),
  ];

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'Peach Music',
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFFFF9B79),
          brightness: Brightness.dark,
          primary: const Color(0xFFFF9B79),
          surface: const Color(0xFF24242C),
        ),
        scaffoldBackgroundColor: const Color(0xFF101014),
        appBarTheme: const AppBarTheme(backgroundColor: Color(0xFF101014), elevation: 0, foregroundColor: Colors.white),
        textTheme: const TextTheme(
          bodyLarge: TextStyle(color: Colors.white),
          bodyMedium: TextStyle(color: Colors.white70),
          titleLarge: TextStyle(color: Colors.white),
        ),
        sliderTheme: const SliderThemeData(
          activeTrackColor: Color(0xFFFF9B79),
          inactiveTrackColor: Color(0xFF24242C),
          thumbColor: Color(0xFFFF9B79),
          trackHeight: 4,
        ),
      ),
      home: Scaffold(
        backgroundColor: const Color(0xFF101014),
        body: Stack(
          children: [
            Column(
              children: [
                Expanded(child: _screen()),
                _miniPlayerSlot(),
                _bottomNav(),
              ],
            ),
            _overlaySlot(),
          ],
        ),
      ),
    );
  }

  Widget _bottomNav() {
    return Container(
      decoration: const BoxDecoration(color: Color(0xFF19191F), border: Border(top: BorderSide(color: Color(0xFF24242C)))),
      child: SafeArea(
        child: Row(
          mainAxisAlignment: MainAxisAlignment.spaceAround,
          children: List.generate(_tabs.length, (i) {
            final active = _index == i;
            return GestureDetector(
              onTap: () => setState(() => _index = i),
              behavior: HitTestBehavior.opaque,
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(active ? _tabs[i].filled : _tabs[i].outline, color: active ? const Color(0xFFFF9B79) : const Color(0xFF70707B), size: 22),
                    const SizedBox(height: 2),
                    Text(_tabs[i].label, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: active ? const Color(0xFFFF9B79) : const Color(0xFF70707B))),
                  ],
                ),
              ),
            );
          }),
        ),
      ),
    );
  }
}

class _TabSpec {
  final IconData outline;
  final IconData filled;
  final String label;
  const _TabSpec(this.outline, this.filled, this.label);
}
