import 'package:flutter/material.dart';

// Original peach mark — silhouette + leaf. No generic music-note logo.
class PeachLogo extends StatelessWidget {
  final double size;
  const PeachLogo({super.key, this.size = 26});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: Stack(
        alignment: Alignment.center,
        children: [
          Container(
            width: size * 0.82,
            height: size * 0.82,
            decoration: const BoxDecoration(
              color: Color(0xFFFF9B79),
              shape: BoxShape.circle,
            ),
          ),
          Positioned(
            top: size * 0.06,
            child: Container(
              width: size * 0.42,
              height: size * 0.42,
              decoration: BoxDecoration(
                color: const Color(0xFFFFC3A9),
                borderRadius: BorderRadius.only(
                  topLeft: Radius.circular(size * 0.3),
                  bottomRight: Radius.circular(size * 0.3),
                ),
              ),
            ),
          ),
          Positioned(
            top: size * 0.02,
            right: size * 0.2,
            child: Transform.rotate(
              angle: -0.6,
              child: Container(
                width: size * 0.22,
                height: size * 0.1,
                decoration: const BoxDecoration(
                  color: Color(0xFF69C995),
                  borderRadius: BorderRadius.all(Radius.circular(20)),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
