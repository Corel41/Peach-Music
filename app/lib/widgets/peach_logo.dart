import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/theme.dart';

/// Original peach-silhouette mark: peach body, leaf and a small headphone arc.
/// Not a music note. Used in the app bar, splash and launcher icon.
class PeachLogo extends StatelessWidget {
  const PeachLogo({super.key, this.size = 72});

  final double size;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(painter: _PeachMarkPainter()),
    );
  }
}

class _PeachMarkPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final body = Paint()..color = PeachColors.peachOrange;
    final bodyLight = Paint()..color = PeachColors.softPeach;
    final leaf = Paint()..color = PeachColors.success;

    // Peach body: two overlapping lobes with a cleft at the top.
    final center = Offset(w * 0.5, h * 0.58);
    final bodyRect = Rect.fromCenter(center: center, width: w * 0.72, height: h * 0.62);
    canvas.drawOval(bodyRect, body);

    final leftLobe = Rect.fromCircle(
      center: Offset(w * 0.40, h * 0.52),
      radius: w * 0.22,
    );
    canvas.drawOval(leftLobe, bodyLight);

    // Cleft: paint the background notch at the top centre.
    final cleft = Path()
      ..moveTo(w * 0.5, h * 0.30)
      ..quadraticBezierTo(w * 0.46, h * 0.40, w * 0.5, h * 0.46)
      ..quadraticBezierTo(w * 0.54, h * 0.40, w * 0.5, h * 0.30);
    canvas.drawPath(cleft, Paint()..color = PeachColors.background);

    // Leaf.
    final leafPath = Path()
      ..moveTo(w * 0.52, h * 0.30)
      ..quadraticBezierTo(w * 0.66, h * 0.12, w * 0.82, h * 0.18)
      ..quadraticBezierTo(w * 0.70, h * 0.34, w * 0.52, h * 0.30);
    canvas.drawPath(leafPath, leaf);

    // Small headphone arc over the peach.
    final arcPaint = Paint()
      ..color = PeachColors.elevatedSurface
      ..style = PaintingStyle.stroke
      ..strokeWidth = w * 0.075
      ..strokeCap = StrokeCap.round;
    final arcRect = Rect.fromCenter(center: center, width: w * 0.82, height: h * 0.70);
    canvas.drawArc(arcRect, math.pi * 1.08, math.pi * 0.84, false, arcPaint);
    // Ear cups.
    canvas.drawCircle(Offset(w * 0.16, h * 0.62), w * 0.065, Paint()..color = PeachColors.elevatedSurface);
    canvas.drawCircle(Offset(w * 0.84, h * 0.62), w * 0.065, Paint()..color = PeachColors.elevatedSurface);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
