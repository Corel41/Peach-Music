import 'package:flutter/material.dart';

import '../../widgets/state_views.dart';

/// Task 13 placeholder library. Task 18 replaces this with favourites,
/// playlists, history and downloads.
class LibraryScreen extends StatelessWidget {
  const LibraryScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Library')),
      body: const EmptyState(
        icon: Icons.library_music_outlined,
        title: 'Your library',
        message: 'Tap the heart on a song to save it here.',
      ),
    );
  }
}
