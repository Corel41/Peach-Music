import 'package:flutter/material.dart';

import 'admin_repository.dart';

class _DashboardViewData {
  const _DashboardViewData(this.dashboard, this.providers);

  final DashboardData dashboard;
  final List<Map<String, dynamic>> providers;
}

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key, required this.repository});

  final AdminRepository repository;

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  late Future<_DashboardViewData> _future;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  Future<_DashboardViewData> _load() async {
    final dashboard = await widget.repository.dashboard();
    final providers = await widget.repository.providers();
    return _DashboardViewData(dashboard, providers);
  }

  void _reload() {
    setState(() => _future = _load());
  }

  Future<void> _toggleProvider(String slug, bool enabled) async {
    try {
      await widget.repository.setProviderEnabled(slug, enabled);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(enabled ? 'Provider $slug enabled' : 'Provider $slug disabled')),
      );
      _reload();
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not update the provider')),
      );
    }
  }

  Widget _stat(String label, String value) {
    return Container(
      width: 160,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFF19191F),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12)),
          const SizedBox(height: 6),
          Text(value, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700)),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<_DashboardViewData>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text('Could not load the dashboard.'),
                const SizedBox(height: 12),
                OutlinedButton(onPressed: _reload, child: const Text('Try again')),
              ],
            ),
          );
        }
        final data = snapshot.data!;
        final dashboard = data.dashboard;
        return RefreshIndicator(
          onRefresh: () async => _reload(),
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              Wrap(
                spacing: 12,
                runSpacing: 12,
                children: [
                  _stat('Profiles', '${dashboard.profiles}'),
                  _stat('Songs', '${dashboard.songs}'),
                  _stat('Artists', '${dashboard.artists}'),
                  _stat('Albums', '${dashboard.albums}'),
                  _stat('Audio assets', '${dashboard.audioAssets}'),
                  _stat('Storage (ready audio)', dashboard.storageLabel),
                  _stat('Failed jobs', '${dashboard.failedJobs}'),
                ],
              ),
              const SizedBox(height: 24),
              Text('Jobs by status', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              if (dashboard.jobsByStatus.isEmpty)
                const Text('No jobs yet', style: TextStyle(color: Color(0xFFA4A4AE)))
              else
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final entry in dashboard.jobsByStatus.entries)
                      Chip(label: Text('${entry.key}: ${entry.value}')),
                  ],
                ),
              const SizedBox(height: 24),
              Text('Most streamed songs', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              if (!dashboard.hasStreamData)
                const Text('No data yet', key: Key('dashboard-no-stream-data'), style: TextStyle(color: Color(0xFFA4A4AE)))
              else
                for (var i = 0; i < dashboard.mostStreamed.length; i++)
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: Text('${i + 1}', style: const TextStyle(color: Color(0xFFA4A4AE))),
                    title: Text(dashboard.mostStreamed[i].title),
                    trailing: Text('${dashboard.mostStreamed[i].plays} plays'),
                  ),
              const SizedBox(height: 24),
              Text('Acquisition providers', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
              const SizedBox(height: 4),
              const Text(
                'Storage credentials live in the worker environment variables (R2_*). This screen only turns providers on or off.',
                style: TextStyle(color: Color(0xFFA4A4AE), fontSize: 12),
              ),
              const SizedBox(height: 8),
              if (data.providers.isEmpty)
                const Text('No providers configured', style: TextStyle(color: Color(0xFFA4A4AE)))
              else
                for (final provider in data.providers)
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text((provider['display_name'] as String?) ?? '${provider['slug']}'),
                    subtitle: Text(
                      '${provider['slug']} • worker: R2 secrets are set on the host, not here',
                      style: const TextStyle(color: Color(0xFFA4A4AE), fontSize: 12),
                    ),
                    value: provider['is_enabled'] == true,
                    onChanged: (value) => _toggleProvider(provider['slug'] as String, value),
                  ),
            ],
          ),
        );
      },
    );
  }
}
