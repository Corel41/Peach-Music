import 'package:flutter/material.dart';

import '../../widgets/peach_logo.dart';
import '../../widgets/state_views.dart';

/// Task 13 placeholder search. Task 16 replaces this with the real search flow.
class SearchScreen extends StatelessWidget {
  const SearchScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Search')),
      body: const EmptyState(
        icon: Icons.search_rounded,
        title: 'Find music',
        message: 'Search the catalogue by song or artist.',
      ),
    );
  }
}
