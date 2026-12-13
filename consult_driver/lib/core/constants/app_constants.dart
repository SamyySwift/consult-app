import 'package:flutter_dotenv/flutter_dotenv.dart';

class AppRoutes {
  // Auth
  static const String splash = '/';
  static const String onboarding = '/onboarding';
  static const String login = '/login';
  static const String register = '/register';
  static const String otp = '/otp';
  static const String completeProfile = '/complete-profile';

  // Main shell
  static const String dashboard = '/dashboard';
  static const String jobBoard = '/jobs';
  static const String activeJob = '/jobs/active';
  /// The active-job screen for one job; drivers can have several at once.
  static String activeJobFor(String jobId) => '$activeJob?job=${Uri.encodeQueryComponent(jobId)}';
  static const String earnings = '/earnings';
  static const String profile = '/profile';
}

class AppConstants {
  static const String appName = 'Full Speed Driver';
  static const String appVersion = '1.0.0';

  // TODO: confirm this placeholder address before release (same as client).
  static const String supportEmail = 'support@carpitalconsult.com';

  /// Highway freight-truck hero photo shown behind the dashboard and auth screens.
  static const String heroImageUrl =
      'https://images.unsplash.com/photo-1519003722824-194d4455a60c?q=80&w=2000&auto=format&fit=crop';

  // Railway API Configuration
  static String get apiBaseUrl =>
      dotenv.env['API_BASE_URL'] ?? 'https://carpitalconsult.com';

  static String get wsBaseUrl {
    final base = apiBaseUrl;
    if (base.startsWith('https://')) {
      return 'wss://${base.substring(8)}';
    } else if (base.startsWith('http://')) {
      return 'ws://${base.substring(7)}';
    }
    return 'wss://$base';
  }

  // Storage Keys
  static const String keyUserData = 'driver_user_data';
  static const String keyAuthToken = 'driver_auth_token';

  // Insurance flat fee per booking (₦)
  static const double insuranceFee = 15000;

  // Commission percentage taken from job
  static const double commissionRate = 0.10; // 10%

  // OTP timeout seconds
  static const int otpTimeout = 120;

  // Mock driver ID
  static const String mockDriverId = 'drv_001';
}
