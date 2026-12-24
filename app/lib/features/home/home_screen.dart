import 'package:flutter/material.dart';

import '../../widgets/peach_logo.dart';
import '../../widgets/state_views.dart';

/// Task 13 placeholder home. Task 20 replaces this with real data sections.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Peach Music')),
      body: const EmptyState(
        icon: Icons.music_note_outlined,
        title: 'Welcome to Peach Music',
        message: 'Search for a song to add it to the shared catalogue.',
      ),
    );
  }
}
