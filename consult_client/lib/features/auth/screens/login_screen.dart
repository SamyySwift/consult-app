import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart' show CupertinoIcons;
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:flutter_animate/flutter_animate.dart';
import '../../../core/utils/motion.dart';
import '../providers/auth_provider.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/widgets/tap_target.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/utils/validators.dart';
import '../../../core/widgets/glass.dart';
import '../../../core/widgets/custom_text_field.dart';
import '../widgets/auth_sheet_layout.dart';
import '../widgets/google_logo.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscurePassword = true;

  static const double _pillRadius = 30;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;

    final auth = context.read<AuthProvider>();
    final success = await auth.login(
      email: _emailController.text.trim(),
      password: _passwordController.text,
    );

    if (!mounted) return;

    if (success) {
      context.go(AppConstants.routeHome);
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(auth.errorMessage ?? 'Login failed. Please try again.'),
          backgroundColor: context.colors.error,
        ),
      );
    }
  }

  Future<void> _handleAppleSignIn() async {
    final auth = context.read<AuthProvider>();
    final success = await auth.signInWithApple();
    if (!mounted) return;
    if (success) {
      context.go(AppConstants.routeHome);
    } else if (auth.errorMessage != null && auth.errorMessage!.isNotEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(auth.errorMessage!),
          backgroundColor: context.colors.error,
        ),
      );
    }
  }

  Future<void> _handleGoogleSignIn() async {
    final auth = context.read<AuthProvider>();
    final success = await auth.signInWithGoogle();
    if (!mounted) return;
    if (success) {
      context.go(AppConstants.routeHome);
    } else if (auth.errorMessage != null && auth.errorMessage!.isNotEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(auth.errorMessage!),
          backgroundColor: context.colors.error,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<AuthProvider>(
      builder: (context, auth, _) {
        return AuthSheetLayout(
          sheetHeight: 0.62,
          onBack: () => context.go(AppConstants.routeOnboarding),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Text.rich(
                  TextSpan(
                    style: TextStyle(
                      fontSize: 28,
                      fontWeight: FontWeight.w800,
                      color: Colors.white,
                    ),
                    children: [
                      TextSpan(
                        text: 'Your Car. ',
                        style: TextStyle(color: context.colors.accent),
                      ),
                      TextSpan(text: 'Our Care.'),
                    ],
                  ),
                  textAlign: TextAlign.center,
                ).motionAware(context).fadeIn(duration: 400.ms).slideY(begin: 0.1),

                SizedBox(height: 8),

                Text(
                      'Vetted carriers, live GPS tracking\nand fully insured transit.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 15,
                        color: context.colors.textSecondary,
                        height: 1.5,
                      ),
                    )
                    .motionAware(context, delay: 100.ms)
                    .fadeIn(duration: 400.ms)
                    .slideY(begin: 0.1),

                SizedBox(height: 32),

                CustomTextField(
                      hint: 'Enter Your Email',
                      controller: _emailController,
                      validator: AppValidators.validateEmail,
                      keyboardType: TextInputType.emailAddress,
                      autofillHints: [AutofillHints.email],
                      textInputAction: TextInputAction.next,
                      borderRadius: _pillRadius,
                      prefixIcon: Icon(CupertinoIcons.envelope_fill),
                    )
                    .motionAware(context, delay: 200.ms)
                    .fadeIn(duration: 400.ms)
                    .slideY(begin: 0.1),

                SizedBox(height: 16),

                CustomTextField(
                      hint: 'Enter Your Password',
                      controller: _passwordController,
                      validator: AppValidators.validatePassword,
                      obscureText: _obscurePassword,
                      autofillHints: [AutofillHints.password],
                      textInputAction: TextInputAction.done,
                      onFieldSubmitted: (_) => _submit(),
                      borderRadius: _pillRadius,
                      prefixIcon: Icon(CupertinoIcons.lock_fill),
                      suffixIcon: IconButton(
                        icon: Icon(
                          _obscurePassword
                              ? CupertinoIcons.eye_slash_fill
                              : CupertinoIcons.eye_fill,
                          color: context.colors.textLight,
                        ),
                        onPressed: () => setState(
                          () => _obscurePassword = !_obscurePassword,
                        ),
                      ),
                    )
                    .motionAware(context, delay: 300.ms)
                    .fadeIn(duration: 400.ms)
                    .slideY(begin: 0.1),

                SizedBox(height: 12),

                Align(
                  alignment: Alignment.centerRight,
                  child: TapTarget(
                    onTap: () => context.push(AppConstants.routeForgotPassword),
                    child: Text(
                      'Forgot Password',
                      style: TextStyle(
                        color: context.colors.accent,
                        fontSize: 14,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                  ),
                ).motionAware(context, delay: 350.ms).fadeIn(duration: 400.ms),

                SizedBox(height: 28),

                GlowButton(
                      label: 'Login',
                      isLoading: auth.isLoading,
                      onPressed: auth.isLoading ? null : _submit,
                    )
                    .motionAware(context, delay: 400.ms)
                    .fadeIn(duration: 400.ms)
                    .slideY(begin: 0.1),

                SizedBox(height: 20),

                // Social divider
                Row(
                  children: [
                    Expanded(
                      child: Divider(
                        color: Colors.white.withValues(alpha: 0.1),
                        endIndent: 16,
                      ),
                    ),
                    Text(
                      'or sign in with',
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.45),
                        fontSize: 13,
                      ),
                    ),
                    Expanded(
                      child: Divider(
                        color: Colors.white.withValues(alpha: 0.1),
                        indent: 16,
                      ),
                    ),
                  ],
                ).motionAware(context, delay: 450.ms).fadeIn(duration: 400.ms),

                SizedBox(height: 16),

                // Social Sign In buttons
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    TapTarget(
                      semanticLabel: 'Sign in with Apple',
                      onTap: _handleAppleSignIn,
                      child: Container(
                        width: 52,
                        height: 52,
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.08),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: Colors.white.withValues(alpha: 0.15)),
                        ),
                        child: Center(
                          child: Icon(
                            Icons.apple_rounded,
                            color: Colors.white,
                            size: 28,
                          ),
                        ),
                      ),
                    ),
                    SizedBox(width: 16),
                    TapTarget(
                      semanticLabel: 'Sign in with Google',
                      onTap: _handleGoogleSignIn,
                      child: Container(
                        width: 52,
                        height: 52,
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.08),
                          borderRadius: BorderRadius.circular(16),
                          border: Border.all(color: Colors.white.withValues(alpha: 0.15)),
                        ),
                        child: Center(
                          child: GoogleLogo(size: 24),
                        ),
                      ),
                    ),
                  ],
                ).motionAware(context, delay: 500.ms).fadeIn(duration: 400.ms),

                SizedBox(height: 24),

                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      "Don't have an account? ",
                      style: TextStyle(
                        color: context.colors.textSecondary,
                        fontSize: 14,
                      ),
                    ),
                    TapTarget(
                      onTap: () => context.go(AppConstants.routeRegister),
                      child: Text(
                        'Register',
                        style: TextStyle(
                          color: context.colors.accent,
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ).motionAware(context, delay: 550.ms).fadeIn(duration: 400.ms),
              ],
            ),
          ),
        );
      },
    );
  }
}
