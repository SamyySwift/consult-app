import 'dart:math' as math;

import 'package:flutter/cupertino.dart' show CupertinoIcons;
import 'package:flutter/material.dart';

import '../theme/app_colors.dart';
import 'glass.dart';

class DonutSegment {
  final String label;
  final double value;
  final Color color;
  final IconData icon;

  const DonutSegment({
    required this.label,
    required this.value,
    required this.color,
    required this.icon,
  });
}

/// Hero showing a donut split into [segments], with [centerLabel] and
/// [centerValue] in the hole and a legend underneath.
class DonutStatsHero extends StatelessWidget {
  final String centerLabel;
  final String centerValue;
  final String? centerCaption;
  final List<DonutSegment> segments;

  const DonutStatsHero({
    super.key,
    required this.centerLabel,
    required this.centerValue,
    required this.segments,
    this.centerCaption,
  });

  @override
  Widget build(BuildContext context) {
    final total = segments.fold<double>(0, (s, e) => s + e.value);
    final reduceMotion = MediaQuery.disableAnimationsOf(context);

    return Column(
      children: [
        SizedBox(
          height: 240,
          width: 240,
          child: TweenAnimationBuilder<double>(
            tween: Tween(begin: 0, end: 1),
            duration: reduceMotion
                ? Duration.zero
                : const Duration(milliseconds: 900),
            curve: Curves.easeOutCubic,
            builder: (context, t, child) => CustomPaint(
              painter: _DonutPainter(
                segments: segments,
                total: total,
                progress: t,
                trackColor: Colors.white.withValues(alpha: 0.08),
              ),
              child: child,
            ),
            child: Padding(
              padding: const EdgeInsets.all(44),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    centerLabel,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: Colors.white.withValues(alpha: 0.7),
                    ),
                  ),
                  const SizedBox(height: 2),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    child: GradientNumber(centerValue, fontSize: 32),
                  ),
                  if (centerCaption != null) ...[
                    const SizedBox(height: 2),
                    Text(
                      centerCaption!,
                      style: TextStyle(
                        fontSize: 12,
                        color: Colors.white.withValues(alpha: 0.5),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
        const SizedBox(height: 20),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final s in segments)
              Expanded(child: _LegendItem(segment: s, total: total)),
          ],
        ),
      ],
    );
  }
}

class _LegendItem extends StatelessWidget {
  final DonutSegment segment;
  final double total;
  const _LegendItem({required this.segment, required this.total});

  @override
  Widget build(BuildContext context) {
    final percent = total == 0 ? 0 : (segment.value / total * 100).round();
    return Column(
      children: [
        Container(
          width: 36,
          height: 36,
          decoration: BoxDecoration(
            color: segment.color.withValues(alpha: 0.16),
            shape: BoxShape.circle,
          ),
          child: Icon(segment.icon, size: 18, color: segment.color),
        ),
        const SizedBox(height: 8),
        Text(
          '${segment.value.round()}',
          style: const TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.w700,
            color: Colors.white,
          ),
        ),
        Text(
          segment.label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            color: Colors.white.withValues(alpha: 0.9),
          ),
        ),
        Text(
          '$percent%',
          style: TextStyle(
            fontSize: 12,
            color: Colors.white.withValues(alpha: 0.5),
          ),
        ),
      ],
    );
  }
}

class _DonutPainter extends CustomPainter {
  final List<DonutSegment> segments;
  final double total;
  final double progress;
  final Color trackColor;

  _DonutPainter({
    required this.segments,
    required this.total,
    required this.progress,
    required this.trackColor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    const stroke = 22.0;
    final rect = Offset.zero & size;
    final arcRect = rect.deflate(stroke / 2);

    canvas.drawArc(
      arcRect,
      0,
      math.pi * 2,
      false,
      Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke
        ..color = trackColor,
    );
    if (total <= 0) return;

    final visible = segments.where((s) => s.value > 0).toList();
    // A small gap between segments, none when a single one fills the ring.
    final gap = visible.length > 1 ? 0.07 : 0.0;
    final sweepBudget = math.pi * 2 - gap * visible.length;

    var start = -math.pi / 2;
    for (final s in visible) {
      final sweep = sweepBudget * (s.value / total) * progress;
      if (sweep > 0) {
        final paint = Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = stroke
          ..strokeCap = visible.length > 1 ? StrokeCap.round : StrokeCap.butt
          ..color = s.color;
        // Shorten each arc by the cap radius so the rounded ends keep the gap.
        final capInset = visible.length > 1 ? (stroke / 2) / (arcRect.width / 2) : 0.0;
        final drawSweep = math.max(0.001, sweep - capInset * 2);
        canvas.drawArc(arcRect, start + capInset, drawSweep, false, paint);
      }
      start += sweepBudget * (s.value / total) + gap;
    }
  }

  @override
  bool shouldRepaint(_DonutPainter old) =>
      old.progress != progress ||
      old.total != total ||
      old.segments != segments;
}

/// Full-width pill that reveals the next page of a list.
class LoadMoreButton extends StatelessWidget {
  final int remaining;
  final VoidCallback onTap;

  const LoadMoreButton({super.key, required this.remaining, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: 'Load more, $remaining remaining',
      excludeSemantics: true,
      child: GestureDetector(
        onTap: onTap,
        child: GlassPill(
          padding: const EdgeInsets.symmetric(vertical: 14),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                CupertinoIcons.chevron_down,
                size: 16,
                color: context.colors.accent,
              ),
              const SizedBox(width: 8),
              Text(
                'Load more ($remaining)',
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: Colors.white,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Number of items revealed per page.
const int kListPageSize = 5;
