import 'package:flutter_dotenv/flutter_dotenv.dart';

class AppConstants {
  AppConstants._();

  // App Info
  static const String appName = 'Full Speed Logistics';
  static const String appTagline = 'Your vehicle, safely delivered.';
  static const String appVersion = '1.0.0';

  // Legal & support
  static const String termsUrl = 'https://fullspeed-logistics.com/terms';
  static const String privacyUrl = 'https://fullspeed-logistics.com/privacy';
  static const String supportEmail = 'hello@fullspeed-logistics.com';
  static const String supportPhone1 = '+234 909 610 2602';
  static const String supportPhone2 = '+234 806 486 1039';

  /// Car-carrier hero photo used behind the login and home screens.
  static const String heroImageUrl =
      'https://images.unsplash.com/photo-1742940796395-b2a614941353?q=80&w=2000&auto=format&fit=crop';

  // Routes
  static const String routeSplash = '/';
  static const String routeOnboarding = '/onboarding';
  static const String routeLogin = '/login';
  static const String routeRegister = '/register';
  static const String routeOtp = '/otp';
  static const String routeForgotPassword = '/forgot-password';
  static const String routeHome = '/home';
  static const String routeBookings = '/bookings';
  static const String routeTrack = '/track';
  static const String routeGarage = '/garage';
  static const String routePayments = '/payments';
  static const String routeProfile = '/profile';
  static const String routeBookingNew = '/booking/new';
  static const String routeNotifications = '/notifications';

  // Railway API Backend Configuration
  static String get apiBaseUrl =>
      dotenv.env['API_BASE_URL'] ?? 'https://carpitalconsult.com';

  /// WebSocket origin for live tracking, derived from [apiBaseUrl] so the two
  /// can never drift apart across environments.
  static String get wsBaseUrl =>
      apiBaseUrl.replaceFirst(RegExp(r'^http'), 'ws');

  // Paystack
  // No key lives in the app: the backend (PAYSTACK_SECRET_KEY) initialises and
  // verifies every payment, see backend/src/routes/payments.ts.

  // Pricing (NGN)
  static const double standardServicePrice = 75000;
  static const double expressServicePrice = 120000;
  static const double whiteGloveServicePrice = 200000;
  static const double enclosedTransportAddon = 30000;
  static const double insuranceFee = 15000;

  // Storage Keys
  static const String keyIsFirstLaunch = 'is_first_launch';
  static const String keyAuthToken = 'auth_token';
  static const String keyUserData = 'user_data';
  /// Set once the user has chosen to look around without an account.
  static const String keyGuestMode = 'guest_mode';

  // OTP Timeout (seconds)
  static const int otpTimeoutSeconds = 60;
}
