import 'package:flutter/material.dart';
import '../widgets/branding.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  static const _settings = [
    (Icons.tune, 'Playback', 'Standard · Crossfade off'),
    (Icons.signal_cellular_alt, 'Audio quality', 'Wi-Fi: High · Data: Standard'),
    (Icons.download, 'Downloads', 'Wi-Fi only'),
    (Icons.palette, 'Appearance', 'Dark'),
    (Icons.notifications, 'Notifications', 'New music · Invites'),
    (Icons.lock, 'Privacy', 'Default'),
    (Icons.settings, 'Account', 'Connected to Supabase'),
  ];

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.only(bottom: 16),
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 16, 18, 8),
          child: Row(
            children: [
              const PeachLogo(size: 26),
              const SizedBox(width: 8),
              const Text('Profile', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800)),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 10, 18, 18),
          child: Row(
            children: [
              Container(
                width: 66, height: 66,
                decoration: const BoxDecoration(color: Color(0xFFFF9B79), shape: BoxShape.circle),
                child: const Center(child: Text('A', style: TextStyle(color: Color(0xFF2A1410), fontSize: 26, fontWeight: FontWeight.w800))),
              ),
              const SizedBox(width: 16),
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Alex Mwangi', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
                  const Text('@alex · Nairobi, KE', style: TextStyle(color: Color(0xFFA4A4AE), fontSize: 14)),
                ],
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(child: _Stat('1,284', 'Minutes')),
              SizedBox(width: 12),
              Expanded(child: _Stat('312', 'Songs')),
              SizedBox(width: 12),
              Expanded(child: _Stat('18', 'Playlists')),
            ],
          ),
        ),
        const SizedBox(height: 22),
        _sectionTitle('Peach Wrapped'),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: Container(
            decoration: BoxDecoration(gradient: const LinearGradient(colors: [Color(0xFF69C995), Color(0xFFFF9B79)], begin: Alignment.topLeft, end: Alignment.bottomRight), borderRadius: BorderRadius.circular(24)),
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Your 2025 in music', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Color(0xFF10201C))),
                const SizedBox(height: 2),
                const Text('Top songs, artists and shareable cards.', style: TextStyle(fontSize: 13, color: Color(0xCC10201C))),
              ],
            ),
          ),
        ),
        _sectionTitle('Settings'),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: Container(
            decoration: BoxDecoration(color: const Color(0xFF19191F), borderRadius: BorderRadius.circular(18)),
            child: Column(
              children: [
                for (var i = 0; i < _settings.length; i++) ...[
                  ListTile(
                    leading: Icon(_settings[i].$1, color: const Color(0xFFFF9B79), size: 20),
                    title: Text(_settings[i].$2),
                    subtitle: Text(_settings[i].$3, style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12)),
                    trailing: const Icon(Icons.chevron_right, color: Color(0xFF70707B)),
                  ),
                  if (i < _settings.length - 1) const Divider(height: 1, color: Color(0xFF24242C), indent: 56),
                ],
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
      ],
    );
  }

  Widget _sectionTitle(String t) => Padding(
        padding: const EdgeInsets.fromLTRB(18, 20, 18, 10),
        child: Text(t, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
      );
}

class _Stat extends StatelessWidget {
  final String v;
  final String l;
  const _Stat(this.v, this.l);
  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 16),
      decoration: BoxDecoration(color: const Color(0xFF19191F), borderRadius: BorderRadius.circular(18)),
      child: Column(
        children: [
          Text(v, style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w800)),
          Text(l, style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12)),
        ],
      ),
    );
  }
}
