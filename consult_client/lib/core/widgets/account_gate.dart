import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart' show CupertinoIcons;
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../constants/app_constants.dart';
import 'glass.dart';
import '../../features/auth/providers/auth_provider.dart';

/// Wraps a screen whose content genuinely belongs to an account - a person's
/// own bookings, payments, saved profile or a vehicle they are tracking.
///
/// App Store guideline 5.1.1(v) allows a sign-in wall only on features like
/// these. Everything that is not account based - browsing services, pricing a
/// move - stays open, so those screens are never wrapped in this.
class AccountGate extends StatelessWidget {
  /// Heading on the prompt, naming what signing in unlocks.
  final String title;

  /// One line on why an account is needed for this particular screen.
  final String subtitle;

  final Widget child;

  const AccountGate({
    super.key,
    required this.title,
    required this.subtitle,
    required this.child,
  });

  @override
  Widget build(BuildContext context) {
    return Consumer<AuthProvider>(
      builder: (context, auth, _) {
        if (!auth.needsAccount) return child;

        return Scaffold(
          backgroundColor: Colors.black,
          body: Stack(
            children: [
              const Positioned.fill(child: AuroraBackground()),
              Column(
                children: [
                  GlassPageHeader(title: title),
                  Expanded(
                    child: Center(
                      child: Padding(
                        padding: EdgeInsets.fromLTRB(
                          24,
                          0,
                          24,
                          MediaQuery.paddingOf(context).bottom + 24,
                        ),
                        child: GlassEmptyState(
                          icon: CupertinoIcons.person_crop_circle,
                          title: 'Sign in to continue',
                          subtitle: subtitle,
                          action: GlassPillButton(
                            icon: CupertinoIcons.arrow_right_circle_fill,
                            label: 'Sign In',
                            onTap: () async {
                              await auth.clearGuest();
                              if (context.mounted) {
                                context.go(AppConstants.routeLogin);
                              }
                            },
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }
}
