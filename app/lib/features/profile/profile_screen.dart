import 'package:flutter/material.dart';

import '../../widgets/state_views.dart';

/// Task 13 placeholder profile. Task 14 replaces this with the real profile
/// and playback settings screen.
class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: const EmptyState(
        icon: Icons.person_outline_rounded,
        title: 'Profile',
        message: 'Your account and playback settings live here.',
      ),
    );
  }
}
