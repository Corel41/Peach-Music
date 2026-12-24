import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../data/repositories/library_repository.dart';
import '../../services/playback_service.dart';
import '../../widgets/state_views.dart';
import '../search/song_result_tile.dart';

/// Recently played songs, grouped by local day and refreshed by Realtime.
class HistoryView extends ConsumerStatefulWidget {
  const HistoryView({super.key});

  @override
  ConsumerState<HistoryView> createState() => _HistoryViewState();
}

class _HistoryViewState extends ConsumerState<HistoryView> {
  StreamSubscription<List<HistoryEntry>>? _subscription;
  bool _loading = true;
  String? _error;
  List<HistoryEntry> _entries = const [];

  @override
  void initState() {
    super.initState();
    Future.microtask(_initialLoad);
  }

  Future<void> _initialLoad() async {
    try {
      final entries = await ref.read(libraryRepositoryProvider).listHistory();
      if (mounted) {
        setState(() {
          _entries = entries;
          _loading = false;
          _error = null;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'Could not load your listening history';
          _loading = false;
        });
      }
    }
    try {
      _subscription?.cancel();
      _subscription = ref.read(libraryRepositoryProvider).watchHistory().listen(
        (entries) {
          if (mounted) setState(() => _entries = entries);
        },
        onError: (Object error, StackTrace stack) {
          // Live updates are optional; the loaded list stays visible.
        },
      );
    } catch (_) {
      // Realtime unavailable: keep the loaded list.
    }
  }

  @override
  void dispose() {
    _subscription?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const LoadingView();
    if (_error != null) return ErrorStateView(message: _error!, onRetry: () {
      setState(() {
        _loading = true;
        _error = null;
      });
      _initialLoad();
    });
    if (_entries.isEmpty) {
      return const EmptyState(
        icon: Icons.history_rounded,
        title: 'No listening history yet',
        message: 'Play a song and it will show up here.',
      );
    }
    final days = groupHistoryByDay(_entries);
    return RefreshIndicator(
      color: PeachColors.peachOrange,
      onRefresh: _initialLoad,
      child: ListView(
        padding: const EdgeInsets.only(bottom: 24),
        children: [
          for (final day in days) ...[
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
              child: Text(
                day.label,
                style: Theme.of(context).textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: PeachColors.secondaryText,
                    ),
              ),
            ),
            for (final entry in day.entries)
              SongResultTile(
                song: entry.song,
                trailing: Text(
                  _timeLabel(entry.playedAt),
                  style: const TextStyle(color: PeachColors.mutedText, fontSize: 12),
                ),
                onTap: () => ref.read(playbackControllerProvider.notifier).playSong(entry.song),
                onPlay: () => ref.read(playbackControllerProvider.notifier).playSong(entry.song),
                onAddToQueue: () => ref.read(playbackControllerProvider.notifier).addToQueue(entry.song),
              ),
          ],
        ],
      ),
    );
  }

  String _timeLabel(DateTime playedAt) {
    final local = playedAt.toLocal();
    return '${local.hour.toString().padLeft(2, '0')}:${local.minute.toString().padLeft(2, '0')}';
  }
}
