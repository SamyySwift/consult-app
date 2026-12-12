import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:flutter_animate/flutter_animate.dart';
import '../../../core/utils/motion.dart';
import '../providers/auth_provider.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/theme/driver_colors.dart';
import '../../../core/widgets/glass.dart';

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  @override
  void initState() {
    super.initState();
    _navigate();
  }

  Future<void> _navigate() async {
    // Touch the provider first so restoring the saved session runs alongside
    // the splash animation, then wait for it. Reading isAuthenticated before
    // the restore finishes reports a signed-out driver and would bounce them
    // to the login screen on every launch.
    final auth = context.read<AuthProvider>();
    await Future.wait([
      Future<void>.delayed(const Duration(milliseconds: 2400)),
      auth.ready,
    ]);
    if (!mounted) return;
    if (auth.isAuthenticated) {
      if (auth.driver?.isProfileCompleted == true) {
        context.go(AppRoutes.dashboard);
      } else {
        context.go(AppRoutes.completeProfile);
      }
    } else {
      context.go(AppRoutes.onboarding);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        children: [
          const Positioned.fill(child: AuroraBackground()),
          Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            // Carpital Logo
            DecoratedBox(
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                boxShadow: [
                  BoxShadow(color: DriverColors.accent.withValues(alpha: 0.25), blurRadius: 50, spreadRadius: 4),
                ],
              ),
              child: GlassContainer(
                width: 140,
                height: 140,
                radius: 70,
                glow: true,
                padding: const EdgeInsets.all(22),
                child: Image.asset(
                  'assets/images/logo_white.png',
                  fit: BoxFit.contain,
                ),
              ),
            )
                .motionAware(context)
                .scale(duration: 600.ms, curve: Curves.easeOutBack)
                .fadeIn(duration: 400.ms),

            const SizedBox(height: 16),

            // Driver Label with Black Font
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              decoration: BoxDecoration(
                color: DriverColors.accent,
                borderRadius: BorderRadius.circular(20),
                boxShadow: [
                  BoxShadow(
                    color: DriverColors.accent.withValues(alpha: 0.4),
                    blurRadius: 12,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: const Text(
                'DRIVER',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w900,
                  color: Colors.black,
                  letterSpacing: 3,
                ),
              ),
            )
                .motionAware(context, delay: 150.ms)
                .fadeIn(duration: 400.ms)
                .scale(begin: const Offset(0.8, 0.8)),

            const SizedBox(height: 20),

            const Text(
              'CONSULT',
              style: TextStyle(
                fontSize: 32,
                fontWeight: FontWeight.w900,
                color: Colors.white,
                letterSpacing: 2,
              ),
            ).motionAware(context, delay: 200.ms).fadeIn(duration: 400.ms).slideY(begin: 0.1),

            const SizedBox(height: 8),

            GlassPill(
              tint: DriverColors.accent,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 5),
              child: const Text(
                'LOGISTICS FLEET',
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: FontWeight.w800,
                  color: DriverColors.accent,
                  letterSpacing: 2,
                ),
              ),
            ).motionAware(context, delay: 350.ms).fadeIn(duration: 400.ms).scale(begin: const Offset(0.8, 0.8)),

            const SizedBox(height: 80),

            const CircularProgressIndicator(
              color: DriverColors.accent,
              strokeWidth: 2.5,
            ).motionAware(context, delay: 500.ms).fadeIn(duration: 400.ms),
          ],
        ),
      ),
        ],
      ),
    );
  }
}
