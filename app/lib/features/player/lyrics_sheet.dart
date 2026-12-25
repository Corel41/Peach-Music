import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme.dart';
import '../../services/lyrics_service.dart';
import '../../services/playback_service.dart';

/// Opens the lyrics sheet for the current song. Synced lyrics follow playback.
Future<void> showLyricsSheet(
  BuildContext context, {
  required String title,
  required String artist,
  int? durationMs,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    backgroundColor: PeachColors.secondaryBackground,
    builder: (_) => FractionallySizedBox(
      heightFactor: 0.88,
      child: LyricsSheet(title: title, artist: artist, durationMs: durationMs),
    ),
  );
}

class LyricsSheet extends ConsumerStatefulWidget {
  const LyricsSheet({super.key, required this.title, required this.artist, this.durationMs});

  final String title;
  final String artist;
  final int? durationMs;

  @override
  ConsumerState<LyricsSheet> createState() => _LyricsSheetState();
}

class _LyricsSheetState extends ConsumerState<LyricsSheet> {
  static const _lineHeight = 44.0;

  final ScrollController _scroll = ScrollController();
  Future<Lyrics?>? _future;
  int _lastActive = -1;

  @override
  void initState() {
    super.initState();
    _future = ref.read(lyricsServiceProvider).fetch(
          title: widget.title,
          artist: widget.artist,
          durationMs: widget.durationMs,
        );
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  void _syncScroll(int active) {
    if (!_scroll.hasClients) return;
    final target = active <= 1 ? 0.0 : (active - 1) * _lineHeight;
    final max = _scroll.position.maxScrollExtent;
    final offset = target.clamp(0.0, max);
    _scroll.animateTo(offset, duration: const Duration(milliseconds: 300), curve: Curves.easeOut);
  }

  Widget _header() {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 8, 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Lyrics',
                  style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 2),
                Text(
                  '${widget.title} • ${widget.artist}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: PeachColors.secondaryText, fontSize: 13),
                ),
              ],
            ),
          ),
          IconButton(
            key: const Key('lyrics-close'),
            tooltip: 'Close',
            onPressed: () => Navigator.of(context).maybePop(),
            icon: const Icon(Icons.close_rounded),
          ),
        ],
      ),
    );
  }

  Widget _message(IconData icon, String text) {
    return Expanded(
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 40, color: PeachColors.mutedText),
              const SizedBox(height: 12),
              Text(
                text,
                textAlign: TextAlign.center,
                style: const TextStyle(color: PeachColors.secondaryText),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _synced(Lyrics lyrics) {
    final position = ref.watch(playbackControllerProvider.select((p) => p.position));
    final active = lyrics.activeIndex(position);
    if (active != _lastActive) {
      _lastActive = active;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _syncScroll(active);
      });
    }
    return Expanded(
      child: ListView.builder(
        controller: _scroll,
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 40),
        itemCount: lyrics.lines.length,
        itemBuilder: (context, index) {
          final line = lyrics.lines[index];
          final isActive = index == active;
          final isPast = index < active;
          return Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: AnimatedDefaultTextStyle(
              duration: const Duration(milliseconds: 200),
              style: TextStyle(
                fontSize: isActive ? 20 : 16,
                height: 1.35,
                fontWeight: isActive ? FontWeight.w700 : FontWeight.w500,
                color: isActive
                    ? PeachColors.peachOrange
                    : isPast
                        ? PeachColors.secondaryText
                        : PeachColors.mutedText,
              ),
              child: Text(line.text, key: index == active ? const Key('lyrics-active') : null),
            ),
          );
        },
      ),
    );
  }

  Widget _plain(Lyrics lyrics) {
    return Expanded(
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 40),
        child: Text(
          lyrics.plain,
          key: const Key('lyrics-plain'),
          style: const TextStyle(fontSize: 17, height: 1.6),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _header(),
          const Divider(height: 1),
          FutureBuilder<Lyrics?>(
            future: _future,
            builder: (context, snapshot) {
              if (snapshot.connectionState != ConnectionState.done) {
                return const Expanded(
                  child: Center(
                    child: CircularProgressIndicator(color: PeachColors.peachOrange),
                  ),
                );
              }
              final lyrics = snapshot.data;
              if (lyrics == null) {
                return _message(
                  Icons.lyrics_outlined,
                  'No lyrics found for this song.\nLyrics come from LRCLIB.',
                );
              }
              if (lyrics.instrumental) {
                return _message(Icons.music_note_rounded, 'This track is instrumental.');
              }
              if (lyrics.hasSynced) return _synced(lyrics);
              if (lyrics.hasText) return _plain(lyrics);
              return _message(
                Icons.lyrics_outlined,
                'No lyrics found for this song.\nLyrics come from LRCLIB.',
              );
            },
          ),
        ],
      ),
    );
  }
}
