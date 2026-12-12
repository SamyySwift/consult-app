import 'package:flutter/foundation.dart';
import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart';
import 'package:google_sign_in/google_sign_in.dart';
import '../models/user_model.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/network/api_client.dart';
import '../../../core/services/push_notification_service.dart';

enum AuthStatus { initial, loading, authenticated, unauthenticated, error }

class AuthProvider extends ChangeNotifier {
  final ApiClient _api = ApiClient.instance;

  AuthStatus _status = AuthStatus.initial;
  UserModel? _user;
  String? _errorMessage;
  bool _isInitialized = false;
  bool _isGuest = false;

  AuthStatus get status => _status;
  UserModel? get user => _user;
  String? get errorMessage => _errorMessage;
  bool get isLoggedIn => _status == AuthStatus.authenticated && _user != null;
  bool get isLoading => _status == AuthStatus.loading;
  bool get isInitialized => _isInitialized;

  /// Looking around without an account. App Store guideline 5.1.1(v) only
  /// permits a sign-in wall on features that are genuinely account based, so
  /// browsing services and pricing a move has to work before anyone registers.
  bool get isGuest => _isGuest && !isLoggedIn;

  /// Placeholder surnames the server assigns when a social provider gives us
  /// no name. Sign in with Apple only ever sends the real name on the very
  /// first authorization, so an account created without it keeps these until
  /// the person tells us themselves.
  static const _placeholderFirstNames = {'Apple', 'Google', 'User', ''};

  /// The account is missing details needed to actually move a vehicle: a real
  /// name to put on the job, and a phone number the driver can reach at pickup.
  bool get needsProfileCompletion {
    final u = _user;
    if (u == null) return false;
    if (u.phone.trim().isEmpty) return true;
    if (_placeholderFirstNames.contains(u.firstName.trim())) return true;
    return false;
  }

  /// Set when the prompt is dismissed with "Later", so it asks again next
  /// launch rather than on every return to the home screen.
  bool _profilePromptDeferred = false;
  bool get profilePromptDeferred => _profilePromptDeferred;
  void deferProfilePrompt() {
    _profilePromptDeferred = true;
    notifyListeners();
  }

  /// True when the signed-in account is needed: placing a booking, paying,
  /// tracking a vehicle, or anything under Bookings, Payments or Profile.
  bool get needsAccount => !isLoggedIn;

  AuthProvider() {
    _initializeAuth();
  }

  Future<void> _initializeAuth() async {
    try {
      await _api.init();

      if (_api.token != null && _api.token!.isNotEmpty) {
        // Fetch current profile from Railway backend
        final res = await _api.get('/api/auth/me');
        if (res.isSuccess && res.data is Map) {
          _user = UserModel.fromJson(res.data as Map<String, dynamic>);
          _status = AuthStatus.authenticated;
          await _saveUser();
        } else {
          // Token expired or server unreachable, fallback to cached user
          await _loadCachedUser();
        }
      } else {
        await _loadCachedUser();
      }
    } catch (e) {
      debugPrint('Auth initialization error: $e');
      _status = AuthStatus.unauthenticated;
    } finally {
      // A guest who already chose to look around shouldn't be sent back to
      // the onboarding wall on every launch.
      if (_status != AuthStatus.authenticated) {
        try {
          final prefs = await SharedPreferences.getInstance();
          _isGuest = prefs.getBool(AppConstants.keyGuestMode) ?? false;
        } catch (_) {
          _isGuest = false;
        }
        // The browsing token is short lived, so a returning guest needs a new
        // one before the address fields will work.
        if (_isGuest) {
          await _api.setToken(null);
          await _ensureGuestToken();
        }
      }
      _isInitialized = true;
      notifyListeners();
    }
  }

  /// Fetches the browsing-only token that address search, the map picker and
  /// routing need. It carries no identity and is rejected by every endpoint
  /// that holds someone's data, so a failure here only costs address lookup.
  Future<void> _ensureGuestToken() async {
    final existing = _api.token;
    if (existing != null && existing.isNotEmpty) return;
    try {
      final res = await _api.post('/api/auth/guest', {});
      final token = (res.data is Map) ? (res.data as Map)['token'] as String? : null;
      if (token != null && token.isNotEmpty) {
        await _api.setToken(token, guest: true);
      }
    } catch (e) {
      debugPrint('Guest token unavailable: $e');
    }
  }

  /// Enters the app without an account.
  Future<void> continueAsGuest() async {
    _isGuest = true;
    _status = AuthStatus.unauthenticated;
    await _ensureGuestToken();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(AppConstants.keyGuestMode, true);
    } catch (_) {
      // Browsing still works for this run even if the choice can't be stored.
    }
    notifyListeners();
  }

  /// Drops guest mode, e.g. when heading to sign in or register.
  Future<void> clearGuest() async {
    _isGuest = false;
    // Drop the browsing token so a real sign-in starts from nothing.
    await _api.setToken(null);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(AppConstants.keyGuestMode);
    } catch (_) {}
    notifyListeners();
  }

  Future<void> _loadCachedUser() async {
    final prefs = await SharedPreferences.getInstance();
    final userData = prefs.getString(AppConstants.keyUserData);
    if (userData != null) {
      try {
        _user = UserModel.fromJson(
          jsonDecode(userData) as Map<String, dynamic>,
        );
        _status = AuthStatus.authenticated;
      } catch (_) {
        _status = AuthStatus.unauthenticated;
      }
    } else {
      _status = AuthStatus.unauthenticated;
    }
  }

  /// Login via Railway API
  Future<bool> login({required String email, required String password}) async {
    _status = AuthStatus.loading;
    _errorMessage = null;
    notifyListeners();

    try {
      final res = await _api.post('/api/auth/login', {
        'email': email.trim(),
        'password': password,
      });

      if (res.isSuccess && res.data is Map) {
        final data = res.data as Map<String, dynamic>;
        await _api.setToken(data['token'] as String?);
        _user = UserModel.fromJson(data['user'] as Map<String, dynamic>);
        await _saveUser();
        _status = AuthStatus.authenticated;
        notifyListeners();
        return true;
      } else {
        _status = AuthStatus.error;
        _errorMessage =
            res.errorMessage ?? 'Unable to sign in. Please try again.';
        notifyListeners();
        return false;
      }
    } catch (e) {
      _status = AuthStatus.error;
      _errorMessage = 'An unexpected error occurred. Please try again.';
      notifyListeners();
      return false;
    }
  }

  /// Sign In with Apple ID
  Future<bool> signInWithApple() async {
    _status = AuthStatus.loading;
    _errorMessage = null;
    notifyListeners();

    try {
      final credential = await SignInWithApple.getAppleIDCredential(
        scopes: [
          AppleIDAuthorizationScopes.email,
          AppleIDAuthorizationScopes.fullName,
        ],
      );

      final res = await _api.post('/api/auth/apple', {
        'appleId': credential.userIdentifier,
        'identityToken': credential.identityToken,
        'email': credential.email,
        'firstName': credential.givenName,
        'lastName': credential.familyName,
      });

      if (res.isSuccess && res.data is Map) {
        final data = res.data as Map<String, dynamic>;
        await _api.setToken(data['token'] as String?);
        _user = UserModel.fromJson(data['user'] as Map<String, dynamic>);
        await _saveUser();
        _status = AuthStatus.authenticated;
        notifyListeners();
        return true;
      } else {
        _status = AuthStatus.error;
        _errorMessage = res.errorMessage ?? 'Apple Sign-In failed. Please try again.';
        notifyListeners();
        return false;
      }
    } on SignInWithAppleAuthorizationException catch (e) {
      if (e.code == AuthorizationErrorCode.canceled) {
        _status = AuthStatus.unauthenticated;
        _errorMessage = null;
      } else {
        _status = AuthStatus.error;
        _errorMessage = e.message;
      }
      notifyListeners();
      return false;
    } catch (e) {
      debugPrint('Apple Sign-In error: $e');
      _status = AuthStatus.error;
      _errorMessage = 'Apple Sign-In failed: $e';
      notifyListeners();
      return false;
    }
  }

  bool _googleInitialized = false;

  /// Sign In with Google OAuth
  Future<bool> signInWithGoogle() async {
    _status = AuthStatus.loading;
    _errorMessage = null;
    notifyListeners();

    try {
      if (!_googleInitialized) {
        await GoogleSignIn.instance.initialize(
          clientId: defaultTargetPlatform == TargetPlatform.iOS
              ? '156297334081-jknkoc20qrgbhj9vgvalf4rp3crmclvo.apps.googleusercontent.com'
              : null,
        );
        _googleInitialized = true;
      }

      final account = await GoogleSignIn.instance.authenticate(
        scopeHint: const ['email', 'profile'],
      );

      final auth = account.authentication;
      final nameParts = (account.displayName ?? '').trim().split(' ');
      final firstName = nameParts.isNotEmpty && nameParts.first.isNotEmpty
          ? nameParts.first
          : 'Google';
      final lastName = nameParts.length > 1 ? nameParts.sublist(1).join(' ') : 'User';

      final res = await _api.post('/api/auth/google', {
        'googleId': account.id,
        'idToken': auth.idToken,
        'email': account.email,
        'firstName': firstName,
        'lastName': lastName,
        'avatarUrl': account.photoUrl,
      });

      if (res.isSuccess && res.data is Map) {
        final data = res.data as Map<String, dynamic>;
        await _api.setToken(data['token'] as String?);
        _user = UserModel.fromJson(data['user'] as Map<String, dynamic>);
        await _saveUser();
        _status = AuthStatus.authenticated;
        notifyListeners();
        return true;
      } else {
        _status = AuthStatus.error;
        _errorMessage = res.errorMessage ?? 'Google Sign-In failed. Please try again.';
        notifyListeners();
        return false;
      }
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled) {
        _status = AuthStatus.unauthenticated;
        notifyListeners();
        return false;
      }
      debugPrint('Google Sign-In exception: ${e.code} ${e.description}');
      _status = AuthStatus.error;
      _errorMessage = e.description ?? 'Google Sign-In was cancelled or failed.';
      notifyListeners();
      return false;
    } catch (e) {
      debugPrint('Google Sign-In error: $e');
      _status = AuthStatus.error;
      _errorMessage = 'Google Sign-In failed: $e';
      notifyListeners();
      return false;
    }
  }

  /// Registration via Railway API
  Future<bool> register({
    required String firstName,
    required String lastName,
    required String email,
    required String phone,
    required String password,
  }) async {
    _status = AuthStatus.loading;
    _errorMessage = null;
    notifyListeners();

    try {
      final res = await _api.post('/api/auth/register', {
        'firstName': firstName.trim(),
        'lastName': lastName.trim(),
        'email': email.trim(),
        'phone': phone.trim(),
        'password': password,
      });

      if (res.isSuccess) {
        _user = UserModel(
          id: (res.data is Map ? res.data['userId'] : null) ?? '',
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          createdAt: DateTime.now(),
        );
        _status = AuthStatus.unauthenticated;
        notifyListeners();
        return true;
      } else {
        _status = AuthStatus.error;
        _errorMessage = res.errorMessage ?? 'Sign up failed. Please try again.';
        notifyListeners();
        return false;
      }
    } catch (e) {
      _status = AuthStatus.error;
      _errorMessage = 'Sign up error: $e';
      notifyListeners();
      return false;
    }
  }

  /// OTP verification via Railway API
  Future<bool> verifyOtp(String otp, {String? email}) async {
    _status = AuthStatus.loading;
    _errorMessage = null;
    notifyListeners();

    try {
      final targetEmail = (email != null && email.isNotEmpty)
          ? email.trim()
          : _user?.email;
      if (targetEmail == null || targetEmail.isEmpty) {
        _status = AuthStatus.unauthenticated;
        _errorMessage = 'No email address found to verify.';
        notifyListeners();
        return false;
      }

      final res = await _api.post('/api/auth/verify-otp', {
        'email': targetEmail,
        'otp': otp.trim(),
      });

      if (res.isSuccess && res.data is Map) {
        final data = res.data as Map<String, dynamic>;
        await _api.setToken(data['token'] as String?);
        _user = UserModel.fromJson(data['user'] as Map<String, dynamic>);
        await _saveUser();
        _status = AuthStatus.authenticated;
        notifyListeners();
        return true;
      } else {
        _status = AuthStatus.unauthenticated;
        _errorMessage = res.errorMessage ?? 'Invalid verification code.';
        notifyListeners();
        return false;
      }
    } catch (e) {
      _status = AuthStatus.unauthenticated;
      _errorMessage = 'Invalid verification code.';
      notifyListeners();
      return false;
    }
  }

  /// Resend Signup OTP via Railway API (triggers Resend)
  Future<bool> resendOtp(String email) async {
    _status = AuthStatus.loading;
    _errorMessage = null;
    notifyListeners();

    try {
      final res = await _api.post('/api/auth/resend-otp', {
        'email': email.trim(),
      });

      _status = AuthStatus.unauthenticated;
      if (res.isSuccess) {
        notifyListeners();
        return true;
      } else {
        _errorMessage = res.errorMessage ?? 'Failed to resend code.';
        notifyListeners();
        return false;
      }
    } catch (e) {
      _status = AuthStatus.unauthenticated;
      _errorMessage = 'Failed to resend code: $e';
      notifyListeners();
      return false;
    }
  }

  Future<bool> updateProfile({
    String? firstName,
    String? lastName,
    String? phone,
    String? avatarUrl,
  }) async {
    if (_user == null) return false;

    // Send update to backend
    final res = await _api.put('/api/auth/profile', {
      'firstName': ?firstName,
      'lastName': ?lastName,
      'phone': ?phone,
      'avatarUrl': ?avatarUrl,
    });

    if (res.isSuccess && res.data is Map && (res.data as Map)['user'] != null) {
      _user = UserModel.fromJson((res.data as Map)['user'] as Map<String, dynamic>);
    } else {
      _user = _user!.copyWith(
        firstName: firstName,
        lastName: lastName,
        phone: phone,
        avatarUrl: avatarUrl,
      );
    }

    await _saveUser();
    notifyListeners();
    return res.isSuccess;
  }

  /// Permanently deletes the signed-in account and every piece of personal
  /// data attached to it, then signs this device out. Required in-app by
  /// App Store Guideline 5.1.1(v); there is no undo.
  Future<bool> deleteAccount() async {
    if (_user == null) return false;

    _errorMessage = null;

    // Unregister the push token first, while the auth token still identifies
    // this device's owner to the server.
    await PushNotificationService.instance.unregisterDevice();

    final res = await _api.delete('/api/auth/account');

    if (!res.isSuccess) {
      _errorMessage = res.errorMessage ?? 'Could not delete your account. Please try again.';
      notifyListeners();
      return false;
    }

    await _api.setToken(null);
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(AppConstants.keyUserData);
    await prefs.remove(AppConstants.keyAuthToken);
    _user = null;
    _status = AuthStatus.unauthenticated;
    notifyListeners();
    return true;
  }

  Future<void> logout() async {
    // Done first, while the auth token is still set: the server identifies
    // the device's owner from it, and the next person to sign in on this
    // phone must not inherit these pushes.
    await PushNotificationService.instance.unregisterDevice();
    await _api.setToken(null);
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(AppConstants.keyUserData);
    await prefs.remove(AppConstants.keyAuthToken);
    _user = null;
    _status = AuthStatus.unauthenticated;
    notifyListeners();
  }

  Future<void> _saveUser() async {
    if (_user == null) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      AppConstants.keyUserData,
      jsonEncode(_user!.toJson()),
    );
  }

  void clearError() {
    _errorMessage = null;
    notifyListeners();
  }
}

extension StringExtension on String {
  String capitalize() {
    if (isEmpty) return this;
    return '${this[0].toUpperCase()}${substring(1).toLowerCase()}';
  }
}
