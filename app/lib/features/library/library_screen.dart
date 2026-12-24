import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import 'downloads_screen.dart';
import 'favourites_screen.dart';
import 'history_screen.dart';
import 'playlist_screen.dart';

/// Library with Favourites, Playlists, History and Downloads tabs.
class LibraryScreen extends ConsumerStatefulWidget {
  const LibraryScreen({super.key});

  @override
  ConsumerState<LibraryScreen> createState() => _LibraryScreenState();
}

class _LibraryScreenState extends ConsumerState<LibraryScreen> {
  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 4,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Library'),
          actions: [
            IconButton(
              tooltip: 'On this device',
              onPressed: () => context.push('/downloads'),
              icon: const Icon(Icons.download_done_rounded),
            ),
          ],
          bottom: const TabBar(
            isScrollable: true,
            tabAlignment: TabAlignment.start,
            labelColor: PeachColors.peachOrange,
            unselectedLabelColor: PeachColors.secondaryText,
            indicatorColor: PeachColors.peachOrange,
            tabs: [
              Tab(text: 'Favourites'),
              Tab(text: 'Playlists'),
              Tab(text: 'History'),
              Tab(text: 'Downloads'),
            ],
          ),
        ),
        body: const TabBarView(
          children: [
            FavouritesView(),
            PlaylistsView(),
            HistoryView(),
            DownloadsScreen(embedded: true),
          ],
        ),
      ),
    );
  }
}
