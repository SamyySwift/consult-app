import 'dart:ui';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:video_player/video_player.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/tap_target.dart';
import '../../../core/widgets/slide_action_button.dart';
import 'package:provider/provider.dart';
import '../providers/auth_provider.dart';

class OnboardingScreen extends StatefulWidget {
  const OnboardingScreen({super.key});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen>
    with WidgetsBindingObserver {
  late VideoPlayerController _videoController;
  bool _isInitialized = false;
  bool _hasError = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _initVideoPlayer();
  }

  Future<void> _initVideoPlayer() async {
    final sources = <String>[
      if (kIsWeb) 'video/main_bg.mp4',
      'assets/video/main_bg.mp4',
      'https://carpitalconsult.com/api/files/assets%2F1790245754648_f6a456e2d4a0.mp4',
      if (kIsWeb) 'video/bg.mp4',
      'assets/video/bg.mp4',
    ];

    for (final src in sources) {
      VideoPlayerController? candidate;
      try {
        if (src.startsWith('http') || kIsWeb) {
          candidate = VideoPlayerController.networkUrl(
            Uri.parse(src),
            videoPlayerOptions: VideoPlayerOptions(mixWithOthers: true),
          );
        } else {
          candidate = VideoPlayerController.asset(
            src,
            videoPlayerOptions: VideoPlayerOptions(mixWithOthers: true),
          );
        }

        await candidate.initialize();
        await candidate.setLooping(true);
        await candidate.setVolume(0.0); // Completely silent
        await candidate.play();
        _videoController = candidate;

        if (mounted) {
          setState(() {
            _isInitialized = true;
          });
        }
        return;
      } catch (e) {
        // A controller that failed to initialise still holds a native player,
        // so each skipped source would otherwise leak one for the whole session.
        await candidate?.dispose();
        debugPrint('Video source ($src) initialization note: $e');
      }
    }

    if (mounted) {
      setState(() {
        _hasError = true;
      });
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (!_isInitialized) return;
    if (state == AppLifecycleState.paused ||
        state == AppLifecycleState.inactive) {
      _videoController.pause();
    } else if (state == AppLifecycleState.resumed) {
      _videoController.play();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    if (_isInitialized) {
      _videoController.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF070709),
      body: Stack(
        fit: StackFit.expand,
        children: [
          // ── Layer 1: Ambient Background Fallback ──────────────────────────
          Container(
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: [
                  Color(0xFF0B1410),
                  Color(0xFF070A09),
                  Color(0xFF060608),
                ],
              ),
            ),
          ),

          // ── Layer 2: Fullscreen Looping Video (Silent & Unobstructed) ─────
          if (_isInitialized && !_hasError)
            SizedBox.expand(
              child: FittedBox(
                fit: BoxFit.cover,
                clipBehavior: Clip.hardEdge,
                child: SizedBox(
                  width: _videoController.value.size.width > 0
                      ? _videoController.value.size.width
                      : 720,
                  height: _videoController.value.size.height > 0
                      ? _videoController.value.size.height
                      : 1280,
                  child: VideoPlayer(_videoController),
                ),
              ),
            ),

          // ── Layer 3: Cinematic Atmospheric Vignettes ──────────────────────
          // Non-blocking gradient overlay so video remains visible in center
          Positioned.fill(
            child: IgnorePointer(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    stops: const [0.0, 0.20, 0.45, 0.70, 1.0],
                    colors: [
                      Colors.black.withValues(alpha: 0.75),
                      Colors.black.withValues(alpha: 0.15),
                      Colors.transparent,
                      Colors.black.withValues(alpha: 0.78),
                      Colors.black.withValues(alpha: 0.96),
                    ],
                  ),
                ),
              ),
            ),
          ),

          // ── Layer 4: Bottom Interactive Hero Deck ─────────────────────────
          SafeArea(
            child: Align(
              alignment: Alignment.bottomCenter,
              child: SingleChildScrollView(
                physics: const ClampingScrollPhysics(),
                padding: const EdgeInsets.symmetric(
                  horizontal: 24,
                  vertical: 18,
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Monumental Editorial Headline
                    _buildHeadline(context),
                    const SizedBox(height: 12),

                    // Supporting Subtitle
                    _buildSubtitle(),
                    const SizedBox(height: 20),

                    // Proof-of-Trust Quality Metrics
                    _buildMetricsRow(),
                    const SizedBox(height: 26),

                    // Slide to Get Started Action Button
                    SlideActionButton(
                      label: 'Slide to Get Started',
                      onSlideComplete: () =>
                          context.go(AppConstants.routeRegister),
                    ),
                    const SizedBox(height: 16),

                    // Secondary Sign-In Link
                    _buildSignInLink(context),
                    const SizedBox(height: 14),

                    // Browsing services and pricing a move are not account
                    // based, so they must be reachable without registering.
                    _buildBrowseLink(context),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBrowseLink(BuildContext context) {
    return Center(
      child: TapTarget(
        onTap: () async {
          await context.read<AuthProvider>().continueAsGuest();
          if (context.mounted) context.go(AppConstants.routeHome);
        },
        child: Text(
          'Browse without an account',
          style: GoogleFonts.plusJakartaSans(
            color: Colors.white.withValues(alpha: 0.75),
            fontSize: 14,
            fontWeight: FontWeight.w600,
            decoration: TextDecoration.underline,
            decorationColor: Colors.white.withValues(alpha: 0.35),
          ),
        ),
      ),
    );
  }

  Widget _buildHeadline(BuildContext context) {
    return Text.rich(
      TextSpan(
        text: 'Relocate Your Vehicle\nWith ',
        style: GoogleFonts.plusJakartaSans(
          fontSize: 32,
          fontWeight: FontWeight.w800,
          color: Colors.white,
          height: 1.15,
          letterSpacing: -0.8,
        ),
        children: [
          WidgetSpan(
            alignment: PlaceholderAlignment.baseline,
            baseline: TextBaseline.alphabetic,
            child: ShaderMask(
              shaderCallback: (bounds) => LinearGradient(
                colors: [
                  context.colors.accent,
                  context.colors.accentLight,
                  Colors.white,
                ],
              ).createShader(bounds),
              child: Text(
                'Absolute Precision.',
                style: GoogleFonts.plusJakartaSans(
                  fontSize: 32,
                  fontWeight: FontWeight.w800,
                  color: Colors.white,
                  height: 1.15,
                  letterSpacing: -0.8,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSubtitle() {
    return Text(
      'White-glove carriers, real-time GPS telemetry tracking, and vetted insured transit nationwide.',
      style: GoogleFonts.plusJakartaSans(
        fontSize: 14.5,
        color: const Color(0xFFA0A0A0),
        height: 1.45,
        letterSpacing: -0.1,
      ),
    );
  }

  Widget _buildMetricsRow() {
    return Row(
      children: [
        _buildMetricPill('100%', 'Insured Transit'),
        const SizedBox(width: 8),
        _buildMetricPill('Live GPS', 'Telemetry Track'),
        const SizedBox(width: 8),
        _buildMetricPill('4.9 ★', 'Client Rating'),
      ],
    );
  }

  Widget _buildMetricPill(String title, String subtitle) {
    return Expanded(
      child: ClipRRect(
        borderRadius: BorderRadius.circular(14),
        child: BackdropFilter(
          filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.06),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: Colors.white.withValues(alpha: 0.12),
                width: 1,
              ),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  title,
                  style: GoogleFonts.plusJakartaSans(
                    color: Colors.white,
                    fontSize: 13,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.2,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  subtitle,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: GoogleFonts.plusJakartaSans(
                    color: const Color(0xFF888888),
                    fontSize: 11,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildSignInLink(BuildContext context) {
    return Center(
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(
            'Already have an account? ',
            style: GoogleFonts.plusJakartaSans(
              color: const Color(0xFF7E7E7E),
              fontSize: 14,
            ),
          ),
          TapTarget(
            onTap: () => context.go(AppConstants.routeLogin),
            child: Text(
              'Sign In →',
              style: GoogleFonts.plusJakartaSans(
                color: Colors.white,
                fontSize: 14,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
