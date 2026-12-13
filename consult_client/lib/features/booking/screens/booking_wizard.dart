import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart' show CupertinoIcons;
import 'package:go_router/go_router.dart';
import '../../../core/constants/app_constants.dart';
import '../../profile/widgets/complete_profile_sheet.dart';
import 'package:provider/provider.dart';

import '../../auth/providers/auth_provider.dart';
import '../providers/booking_provider.dart';
import '../services/payment_service.dart';
import 'paystack_checkout_screen.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/loading_overlay.dart';
import '../steps/step_1_vehicle_details.dart';
import '../steps/step_2_locations.dart';
import '../steps/step_3_service_type.dart';
import '../steps/step_4_insurance.dart';
import '../steps/step_5_documents.dart';
import '../steps/step_6_review_pay.dart';
import '../steps/step_7_confirmation.dart';

const _stepTitles = [
  'Vehicle Details',
  'Pickup & Delivery',
  'Service Type',
  'Insurance',
  'Documents',
  'Review & Pay',
  'Confirmation',
];


class BookingWizard extends StatefulWidget {
  const BookingWizard({super.key});

  @override
  State<BookingWizard> createState() => _BookingWizardState();
}

class _BookingWizardState extends State<BookingWizard> {
  final _pageController = PageController();
  int _currentPage = 0;

  @override
  void dispose() {
    _pageController.dispose();
    super.dispose();
  }

  void _animateToPage(int page) {
    setState(() => _currentPage = page);
    _pageController.animateToPage(
      page,
      duration: Duration(milliseconds: 350),
      curve: Curves.easeInOut,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<BookingProvider>(
      builder: (context, bookingProv, _) {
        final step = _currentPage;
        final isLastStep = step == 6;

        return LoadingOverlay(
          isLoading: bookingProv.isSubmitting,
          message: 'Confirming your booking...',
          child: Scaffold(
            backgroundColor: context.colors.background,
            appBar: step == 6
                ? null
                : AppBar(
                    leading: IconButton(
                      icon: Icon(CupertinoIcons.xmark),
                      onPressed: () {
                        _showExitDialog(context, bookingProv);
                      },
                    ),
                    title: Text(_stepTitles[step]),
                    actions: [
                      if (step > 0)
                        TextButton(
                          onPressed: () {
                            bookingProv.previousStep();
                            _animateToPage(bookingProv.currentStep);
                          },
                          child: Text('Back'),
                        ),
                    ],
                  ),
            body: Column(
              children: [
                // Step progress bar
                if (!isLastStep) _StepProgressBar(currentStep: step, totalSteps: 6),

                // Page content
                Expanded(
                  child: PageView(
                    controller: _pageController,
                    physics: NeverScrollableScrollPhysics(),
                    children: [
                      Step1VehicleDetails(onNext: () => _goNext(bookingProv)),
                      Step2Locations(onNext: () => _goNext(bookingProv)),
                      Step3ServiceType(onNext: () => _goNext(bookingProv)),
                      Step4Insurance(onNext: () => _goNext(bookingProv)),
                      Step5Documents(onNext: () => _goNext(bookingProv)),
                      Step6ReviewPay(onNext: (channel) => _payAndConfirm(bookingProv, channel)),
                      Step7Confirmation(),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  void _goNext(BookingProvider prov) {
    prov.nextStep();
    _animateToPage(prov.currentStep);
  }

  /// Asks a guest to sign in at the point of booking, keeping the quote they
  /// just built so they come back to it rather than starting over.
  Future<void> _promptSignIn() async {
    final proceed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF14171A),
        title: const Text(
          'Sign in to book',
          style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700),
        ),
        content: Text(
          'Your quote is ready. We need an account to confirm the booking, '
          'take payment and keep you updated on the vehicle.',
          style: TextStyle(color: Colors.white.withValues(alpha: 0.7)),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Not now'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Sign In'),
          ),
        ],
      ),
    );

    if (proceed != true || !mounted) return;
    await context.read<AuthProvider>().clearGuest();
    if (mounted) context.go(AppConstants.routeLogin);
  }

  void _showError(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message), backgroundColor: context.colors.error),
    );
  }

  /// Creates the booking (once), takes payment through Paystack, then
  /// confirms with the server before showing the confirmation page.
  Future<void> _payAndConfirm(BookingProvider prov, String channel) async {
    final auth = context.read<AuthProvider>();

    // Pricing a move is open to anyone; placing the booking is not. This is
    // the checkout step guideline 5.1.1(v) allows an account to be required
    // for, and a booking has to belong to a real person to be delivered.
    if (auth.needsAccount) {
      await _promptSignIn();
      return;
    }

    // A booking cannot be dispatched to someone we can't name or ring, and a
    // social sign-in may have given us neither. Mandatory here, unlike the
    // gentler prompt on the home screen.
    if (auth.needsProfileCompletion) {
      final saved = await showCompleteProfileSheet(context, mandatory: true);
      if (!mounted || !saved) return;
    }

    final userId = auth.user!.id;

    // Reuse the booking from an earlier failed attempt instead of duplicating it
    final booking = prov.pendingBooking ?? await prov.submitBooking(userId, keepDraft: true);
    if (!mounted) return;
    if (booking == null) {
      _showError(prov.errorMessage ?? 'Failed to submit booking. Please check connection.');
      return;
    }

    final init = await PaymentService.instance.initialize(bookingId: booking.id, channel: channel);
    if (!mounted) return;
    final session = init.session;
    if (session == null) {
      _showError(init.error ?? 'Could not start payment');
      return;
    }

    await Navigator.of(context).push(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => PaystackCheckoutScreen(session: session),
      ),
    );
    if (!mounted) return;

    // The redirect alone proves nothing; ask the server to confirm with Paystack
    final result = await PaymentService.instance.verify(session.reference);
    if (!mounted) return;

    if (result.paid) {
      prov.completeCheckout();
      _animateToPage(6);
    } else {
      _showError(result.message ?? 'Payment was not completed. You can try again.');
    }
  }

  void _showExitDialog(BuildContext context, BookingProvider prov) {
    showModalBottomSheet(
      context: context,
      backgroundColor: context.colors.surface,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20))),
      builder: (ctx) => Padding(
        padding: EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(width: 36, height: 4, decoration: BoxDecoration(color: context.colors.divider, borderRadius: BorderRadius.circular(2))),
            SizedBox(height: 24),
            Text('Cancel Booking?', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: context.colors.textPrimary)),
            SizedBox(height: 8),
            Text('All progress will be lost.', style: TextStyle(fontSize: 14, color: context.colors.textSecondary)),
            SizedBox(height: 24),
            Row(
              children: [
                Expanded(
                  child: GestureDetector(
                    onTap: () => Navigator.pop(ctx),
                    child: Container(
                      height: 50,
                      decoration: BoxDecoration(color: context.colors.surfaceVariant, borderRadius: BorderRadius.circular(12)),
                      child: Center(child: Text('Continue', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: context.colors.textPrimary))),
                    ),
                  ),
                ),
                SizedBox(width: 12),
                Expanded(
                  child: GestureDetector(
                    onTap: () {
                      Navigator.pop(ctx);
                      prov.resetDraft();
                      context.go('/home');
                    },
                    child: Container(
                      height: 50,
                      decoration: BoxDecoration(color: context.colors.error, borderRadius: BorderRadius.circular(12)),
                      child: Center(child: Text('Cancel', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: Colors.white))),
                    ),
                  ),
                ),
              ],
            ),
            SizedBox(height: 16),
          ],
        ),
      ),
    );
  }
}

class _StepProgressBar extends StatelessWidget {
  final int currentStep;
  final int totalSteps;

  const _StepProgressBar({required this.currentStep, required this.totalSteps});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(24, 8, 24, 12),
      child: Column(
        children: [
          // Progress bar — Tesla-style thin green line
          ClipRRect(
            borderRadius: BorderRadius.circular(3),
            child: LinearProgressIndicator(
              value: (currentStep + 1) / (totalSteps + 1),
              backgroundColor: context.colors.surface,
              valueColor: AlwaysStoppedAnimation<Color>(context.colors.accent),
              minHeight: 4,
            ),
          ),
          SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Step ${currentStep + 1} of ${totalSteps + 1}',
                style: TextStyle(fontSize: 12, color: context.colors.textLight),
              ),
              Text(
                '${((currentStep + 1) / (totalSteps + 1) * 100).round()}%',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: context.colors.accent,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
