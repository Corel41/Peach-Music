import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../data/models/user_preferences.dart';
import '../../data/repositories/profile_repository.dart';
import '../../widgets/state_views.dart';
import '../auth/auth_controller.dart';

class ProfileScreen extends ConsumerStatefulWidget {
  const ProfileScreen({super.key});

  @override
  ConsumerState<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends ConsumerState<ProfileScreen> {
  static const _qualityLabels = {
    'data_saver': 'Data saver',
    'standard': 'Standard',
    'high': 'High',
    'original': 'Original quality',
  };

  bool _loading = true;
  bool _saving = false;
  String? _error;
  String? _displayName;
  String? _username;
  String? _userId;
  UserPreferences _prefs = const UserPreferences();

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    final userId = ref.read(currentUserIdProvider);
    if (userId == null) {
      if (mounted) setState(() => _loading = false);
      return;
    }
    _userId = userId;
    try {
      final repo = ref.read(profileRepositoryProvider);
      final profile = await repo.getProfile(userId);
      final prefs = await repo.getPreferences(userId);
      if (!mounted) return;
      setState(() {
        _displayName = profile?['display_name'] as String?;
        _username = profile?['username'] as String?;
        _prefs = prefs;
        _loading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'Could not load your profile';
          _loading = false;
        });
      }
    }
  }

  Future<void> _save() async {
    final userId = _userId;
    if (userId == null) return;
    setState(() => _saving = true);
    try {
      await ref.read(profileRepositoryProvider).updatePreferences(userId, _prefs);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Settings saved')));
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not save settings')),
      );
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _signOut() async {
    await ref.read(authControllerProvider.notifier).signOut();
    if (mounted) context.go('/login');
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: _buildBody(context),
    );
  }

  Widget _buildBody(BuildContext context) {
    if (_loading) return const LoadingView();
    if (_error != null) return ErrorStateView(message: _error!, onRetry: _load);
    if (_userId == null) {
      return const EmptyState(
        icon: Icons.person_outline_rounded,
        title: 'You are signed out',
        message: 'Sign in to see your profile and playback settings.',
      );
    }

    final name = (_displayName == null || _displayName!.trim().isEmpty) ? 'Peach listener' : _displayName!;
    final initial = name.trim().isEmpty ? 'P' : name.trim().characters.first.toUpperCase();

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      children: [
        Row(
          children: [
            CircleAvatar(
              radius: 32,
              backgroundColor: PeachColors.elevatedSurface,
              child: Text(initial, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700)),
            ),
            const SizedBox(width: 16),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(name, style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 2),
                  Text(
                    '@${_username ?? 'listener'}',
                    style: const TextStyle(color: PeachColors.secondaryText),
                  ),
                ],
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(
            onPressed: _signOut,
            icon: const Icon(Icons.logout_rounded),
            label: const Text('Sign out'),
          ),
        ),
        const SizedBox(height: 16),
        Card(
          color: PeachColors.secondaryBackground,
          elevation: 0,
          margin: EdgeInsets.zero,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          child: Column(
            children: [
              ListTile(
                key: const Key('profile-requests'),
                leading: const Icon(Icons.pending_actions_rounded, color: PeachColors.peachOrange),
                title: const Text('My requests'),
                subtitle: const Text('Tracks you asked Peach to find'),
                trailing: const Icon(Icons.chevron_right_rounded, color: PeachColors.secondaryText),
                onTap: () => context.push('/requests'),
              ),
              const Divider(height: 1),
              ListTile(
                key: const Key('profile-stats'),
                leading: const Icon(Icons.insights_rounded, color: PeachColors.peachOrange),
                title: const Text('My listening'),
                subtitle: const Text('Your time, top songs and top artists'),
                trailing: const Icon(Icons.chevron_right_rounded, color: PeachColors.secondaryText),
                onTap: () => context.push('/stats'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 24),
        Text('Playback settings', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          key: const Key('pref-quality'),
          value: _prefs.preferredQuality,
          decoration: const InputDecoration(labelText: 'Preferred quality'),
          items: UserPreferences.qualities
              .map((q) => DropdownMenuItem(value: q, child: Text(_qualityLabels[q] ?? q)))
              .toList(),
          onChanged: (value) {
            if (value != null) setState(() => _prefs = _prefs.copyWith(preferredQuality: value));
          },
        ),
        const SizedBox(height: 16),
        Row(
          children: [
            const Expanded(child: Text('Crossfade')),
            Text(
              _prefs.crossfadeMs == 0 ? 'Off' : '${(_prefs.crossfadeMs / 1000).toStringAsFixed(0)} s',
              style: const TextStyle(color: PeachColors.secondaryText),
            ),
          ],
        ),
        Slider(
          key: const Key('pref-crossfade'),
          value: _prefs.crossfadeMs.toDouble().clamp(0, 12000),
          min: 0,
          max: 12000,
          divisions: 12,
          label: '${(_prefs.crossfadeMs / 1000).toStringAsFixed(0)} s',
          onChanged: (value) => setState(() => _prefs = _prefs.copyWith(crossfadeMs: value.round())),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Autoplay'),
          subtitle: const Text('Keep playing similar songs when the queue ends'),
          value: _prefs.autoplay,
          onChanged: (value) => setState(() => _prefs = _prefs.copyWith(autoplay: value)),
        ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Download only on Wi-Fi'),
          value: _prefs.downloadsWifiOnly,
          onChanged: (value) => setState(() => _prefs = _prefs.copyWith(downloadsWifiOnly: value)),
        ),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          key: const Key('pref-theme'),
          value: _prefs.theme,
          decoration: const InputDecoration(labelText: 'Theme'),
          items: UserPreferences.themes
              .map((t) => DropdownMenuItem(value: t, child: Text(t[0].toUpperCase() + t.substring(1))))
              .toList(),
          onChanged: (value) {
            if (value != null) setState(() => _prefs = _prefs.copyWith(theme: value));
          },
        ),
        const SizedBox(height: 20),
        FilledButton(
          key: const Key('pref-save'),
          onPressed: _saving ? null : _save,
          child: _saving
              ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
              : const Text('Save settings'),
        ),
      ],
    );
  }
}
