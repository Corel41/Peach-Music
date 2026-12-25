import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../data/repositories/stats_repository.dart';
import '../../services/playback_service.dart';
import '../../widgets/state_views.dart';
import '../search/song_result_tile.dart';

/// "My listening": real totals, plays per day, top songs and artists from the
/// user's own history. Nothing is invented.
class StatsScreen extends ConsumerStatefulWidget {
  const StatsScreen({super.key});

  @override
  ConsumerState<StatsScreen> createState() => _StatsScreenState();
}

class _StatsScreenState extends ConsumerState<StatsScreen> {
  static const _windows = [30, 365];

  bool _loading = true;
  String? _error;
  int _days = 30;
  ListeningStats _stats = const ListeningStats();

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    if (mounted) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final stats = await ref.read(statsRepositoryProvider).load(days: _days);
      if (!mounted) return;
      setState(() {
        _stats = stats;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Could not load your listening stats. Check your connection and try again.';
        _loading = false;
      });
    }
  }

  void _setWindow(int days) {
    if (_days == days) return;
    setState(() => _days = days);
    _load();
  }

  Widget _summary() {
    return Container(
      margin: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: PeachColors.secondaryBackground,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            _days == 30 ? 'Last 30 days' : 'Last 12 months',
            style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 6),
          Text(
            formatListeningTime(_stats.totalMs),
            key: const Key('stats-total-time'),
            style: Theme.of(context).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 4),
          const Text('Time listened', style: TextStyle(color: PeachColors.secondaryText, fontSize: 13)),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(child: _metric('${_stats.totalPlays}', 'Plays')),
              Expanded(child: _metric('${_stats.completedPlays}', 'Finished')),
              Expanded(child: _metric('${_stats.differentSongs}', 'Songs')),
            ],
          ),
        ],
      ),
    );
  }

  Widget _metric(String value, String label) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(value, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
        const SizedBox(height: 2),
        Text(label, style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12)),
      ],
    );
  }

  Widget _daysChart() {
    if (_stats.days.isEmpty) return const SizedBox.shrink();
    final recent = _stats.days.length > 14 ? _stats.days.sublist(_stats.days.length - 14) : _stats.days;
    final maxMs = recent.map((d) => d.msPlayed).fold<int>(1, (a, b) => a > b ? a : b);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Plays by day',
            style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 12),
          SizedBox(
            height: 110,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                for (final day in recent)
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 3),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.end,
                        children: [
                          Container(
                            height: (72 * (day.msPlayed / maxMs)).clamp(4.0, 72.0).toDouble(),
                            decoration: BoxDecoration(
                              color: PeachColors.peachOrange,
                              borderRadius: BorderRadius.circular(6),
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            day.day.length >= 10 ? day.day.substring(8, 10) : day.day,
                            style: const TextStyle(color: PeachColors.mutedText, fontSize: 10),
                          ),
                        ],
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _topSongs() {
    if (_stats.topSongs.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
          child: Text(
            'Top songs',
            style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
          ),
        ),
        for (final entry in _stats.topSongs)
          SongResultTile(
            song: entry.song,
            trailing: Padding(
              padding: const EdgeInsets.only(right: 4),
              child: Text(
                '${entry.plays}x',
                style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12),
              ),
            ),
            onTap: () => ref.read(playbackControllerProvider.notifier).playSong(entry.song),
            onPlay: () => ref.read(playbackControllerProvider.notifier).playSong(entry.song),
            onAddToQueue: () => ref.read(playbackControllerProvider.notifier).addToQueue(entry.song),
          ),
      ],
    );
  }

  Widget _topArtists() {
    if (_stats.topArtists.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
          child: Text(
            'Top artists',
            style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
          ),
        ),
        for (final artist in _stats.topArtists)
          ListTile(
            leading: CircleAvatar(
              backgroundColor: PeachColors.elevatedSurface,
              child: Text(
                artist.artistName.trim().isEmpty ? '?' : artist.artistName.trim()[0].toUpperCase(),
                style: const TextStyle(fontWeight: FontWeight.w700),
              ),
            ),
            title: Text(artist.artistName, maxLines: 1, overflow: TextOverflow.ellipsis),
            subtitle: Text(
              '${artist.plays} ${artist.plays == 1 ? 'play' : 'plays'} • ${formatListeningTime(artist.msPlayed)}',
              style: const TextStyle(color: PeachColors.secondaryText, fontSize: 12),
            ),
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('My listening'),
        actions: [
          for (final days in _windows)
            Padding(
              padding: const EdgeInsets.only(right: 4),
              child: TextButton(
                key: Key('stats-window-$days'),
                onPressed: () => _setWindow(days),
                style: TextButton.styleFrom(
                  foregroundColor: _days == days ? PeachColors.peachOrange : PeachColors.secondaryText,
                ),
                child: Text(days == 30 ? '30 days' : 'Year'),
              ),
            ),
        ],
      ),
      body: _loading
          ? const LoadingView()
          : _error != null
              ? ErrorStateView(message: _error!, onRetry: _load)
              : _stats.isEmpty
                  ? const EmptyState(
                      icon: Icons.insights_rounded,
                      title: 'Nothing to count yet',
                      message: 'Play a song and your listening time, top songs and top artists will show here.',
                    )
                  : RefreshIndicator(
                      color: PeachColors.peachOrange,
                      onRefresh: _load,
                      child: ListView(
                        padding: const EdgeInsets.only(bottom: 32),
                        children: [
                          _summary(),
                          _daysChart(),
                          _topSongs(),
                          _topArtists(),
                        ],
                      ),
                    ),
    );
  }
}
