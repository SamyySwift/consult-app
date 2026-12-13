import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';

import '../network/api_client.dart';
import 'local_notification_service.dart';

/// Handles a push that arrives while the app is terminated or backgrounded.
///
/// Must be a top-level function and must not touch the widget tree: Flutter
/// spins up a separate isolate for it. The system itself draws the banner for
/// a notification message, so there is nothing to do here beyond keeping the
/// handler registered — without one, Firebase logs a warning on every push.
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  debugPrint('Background push received: ${message.messageId}');
}

/// Device push over FCM, which reaches Android directly and iOS through the
/// APNs key uploaded to the Firebase project.
///
/// Every method is a safe no-op when Firebase has no configuration on the
/// device — no `google-services.json` on Android, no `GoogleService-Info.plist`
/// on iOS. The app then behaves exactly as it did before: the bell list and the
/// in-app banners still work over the tracking socket, and nothing throws.
class PushNotificationService {
  PushNotificationService._();
  static final PushNotificationService instance = PushNotificationService._();

  bool _available = false;
  bool _initialised = false;
  String? _registeredToken;
  StreamSubscription<String>? _refreshSubscription;
  StreamSubscription<RemoteMessage>? _foregroundSubscription;

  /// Whether Firebase came up, and so whether device push can work at all.
  bool get isAvailable => _available;

  /// Brings Firebase up and starts listening. Call once, before `runApp`.
  Future<void> initialize() async {
    if (_initialised) return;
    _initialised = true;

    try {
      // Reads the native config file bundled with the app. Throws when that
      // file is missing, which is the un-configured case we tolerate.
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp();
      }
      _available = true;
    } catch (e) {
      debugPrint(
        'Firebase is not configured on this build, so device push is off '
        '(in-app notifications still work): $e',
      );
      return;
    }

    try {
      FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

      // iOS shows nothing for a foreground push unless we draw it ourselves,
      // so let Firebase hand the payload to us rather than the system.
      await FirebaseMessaging.instance
          .setForegroundNotificationPresentationOptions(
        alert: false,
        badge: true,
        sound: false,
      );

      _foregroundSubscription =
          FirebaseMessaging.onMessage.listen(_showForeground);

      // Firebase rotates a device's token on reinstall, restore and at its own
      // discretion; the backend only reaches a device it has the current one for
      _refreshSubscription =
          FirebaseMessaging.instance.onTokenRefresh.listen((token) {
        _registeredToken = null;
        _sendToBackend(token);
      });
    } catch (e) {
      debugPrint('Push listeners could not be attached: $e');
    }
  }

  /// Asks for permission and tells the backend which device to reach this user
  /// on. Safe to call repeatedly — the token is only sent when it changes.
  Future<void> registerDevice() async {
    if (!_available) return;

    try {
      final settings = await FirebaseMessaging.instance.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );

      if (settings.authorizationStatus == AuthorizationStatus.denied) {
        debugPrint('Push permission was declined, so no token is registered.');
        return;
      }

      // On iOS the FCM token is only mintable once APNs has handed one down,
      // which happens a moment after launch.
      if (Platform.isIOS && await _waitForApnsToken() == null) {
        debugPrint('No APNs token yet, so push registration is skipped.');
        return;
      }

      final token = await FirebaseMessaging.instance.getToken();
      if (token == null || token.isEmpty) return;

      await _sendToBackend(token);
    } catch (e) {
      debugPrint('Push registration failed: $e');
    }
  }

  /// Stops pushes to this device, on sign-out. The row is deleted server-side
  /// so the next person to sign in on this phone doesn't get the last one's
  /// updates.
  Future<void> unregisterDevice() async {
    if (!_available) return;

    final token = _registeredToken ?? await _currentToken();
    _registeredToken = null;
    if (token == null || token.isEmpty) return;

    try {
      // Sent while the auth token is still in place, so the server can tell
      // whose device this is.
      await ApiClient.instance.delete(
        '/api/notifications/device',
        {'token': token},
      );
      await FirebaseMessaging.instance.deleteToken();
    } catch (e) {
      debugPrint('Push unregistration failed: $e');
    }
  }

  Future<String?> _currentToken() async {
    try {
      return await FirebaseMessaging.instance.getToken();
    } catch (_) {
      return null;
    }
  }

  /// APNs can take a second or two after launch to issue a token.
  Future<String?> _waitForApnsToken() async {
    for (var attempt = 0; attempt < 10; attempt++) {
      final apns = await FirebaseMessaging.instance.getAPNSToken();
      if (apns != null && apns.isNotEmpty) return apns;
      await Future<void>.delayed(const Duration(milliseconds: 500));
    }
    return null;
  }

  Future<void> _sendToBackend(String token) async {
    if (token == _registeredToken) return;
    if (ApiClient.instance.token == null || ApiClient.instance.token!.isEmpty) {
      // Not signed in yet; registerDevice runs again on sign-in.
      return;
    }

    final platform = Platform.isIOS
        ? 'ios'
        : Platform.isAndroid
            ? 'android'
            : 'unknown';

    final res = await ApiClient.instance.post(
      '/api/notifications/device',
      {'token': token, 'platform': platform},
    );

    if (res.isSuccess) {
      _registeredToken = token;
      debugPrint('Device registered for push ($platform).');
    } else {
      debugPrint('Device could not be registered for push: ${res.errorMessage}');
    }
  }

  void _showForeground(RemoteMessage message) {
    final notification = message.notification;
    final title = notification?.title ?? message.data['title'];
    final body = notification?.body ?? message.data['body'];
    if (title == null && body == null) return;

    LocalNotificationService.instance.showNotification(
      // A 32-bit id the plugin accepts, unique enough that two pushes seconds
      // apart don't overwrite each other
      id: DateTime.now().millisecondsSinceEpoch.remainder(100000),
      title: title ?? 'Full Speed Logistics',
      body: body ?? '',
      payload: message.data['booking_id'] as String?,
    );
  }

  Future<void> dispose() async {
    await _refreshSubscription?.cancel();
    await _foregroundSubscription?.cancel();
  }
}
