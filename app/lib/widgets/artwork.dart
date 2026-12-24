import 'package:flutter/material.dart';

import '../core/theme.dart';
import 'peach_logo.dart';

/// Rounded square artwork slot. Artwork is not downloaded in the MVP, so a
/// peach placeholder is shown when no image key exists.
class SongArtwork extends StatelessWidget {
  const SongArtwork({super.key, this.artworkKey, this.radius = 12, this.size});

  final String? artworkKey;
  final double radius;
  final double? size;

  @override
  Widget build(BuildContext context) {
    final markSize = size == null ? 40.0 : size! * 0.42;
    return ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: Container(
        width: size,
        height: size,
        color: PeachColors.elevatedSurface,
        alignment: Alignment.center,
        child: PeachLogo(size: markSize),
      ),
    );
  }
}
