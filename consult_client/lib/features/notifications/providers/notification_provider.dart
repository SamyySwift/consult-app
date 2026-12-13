import 'dart:async';
import 'package:flutter/foundation.dart';
import '../../../core/network/api_client.dart';
import '../../../core/network/tracking_socket.dart';
import '../../../core/services/local_notification_service.dart';
import '../models/notification_model.dart';
import '../../../core/services/push_notification_service.dart';

class NotificationProvider extends ChangeNotifier {
  List<NotificationModel> _notifications = [];
  bool _isLoading = false;
  String? _errorMessage;
  StreamSubscription<Map<String, dynamic>>? _pushSubscription;

  // Stream controller to broadcast new incoming notifications for in-app alert banners
  final StreamController<NotificationModel> _newNotificationStreamController =
      StreamController<NotificationModel>.broadcast();

  Stream<NotificationModel> get onNewNotification =>
      _newNotificationStreamController.stream;

  List<NotificationModel> get notifications =>
      List.unmodifiable(_notifications);
  bool get isLoading => _isLoading;
  String? get errorMessage => _errorMessage;

  int get unreadCount => _notifications.where((n) => !n.isRead).length;

  List<NotificationModel> get unreadNotifications =>
      _notifications.where((n) => !n.isRead).toList();

  List<NotificationModel> get transitNotifications =>
      _notifications.where((n) => n.bookingId != null).toList();

  bool? _wasLoggedIn;

  NotificationProvider() {
    _listenForPushes();
  }

  /// Loads the bell when the user signs in and empties it on sign-out.
  ///
  /// Driven by [AuthProvider] rather than the constructor, because the auth
  /// token is restored asynchronously and isn't there yet when the providers
  /// are first built.
  void onAuthChanged({required bool isLoggedIn}) {
    if (_wasLoggedIn == isLoggedIn) return;
    _wasLoggedIn = isLoggedIn;

    // This runs while the widget tree is building, so never notify
    // synchronously.
    Future.microtask(() {
      if (isLoggedIn) {
        fetchNotifications();
        // Now that there's an auth token, tell the backend which device to
        // reach this user on. Sign-out is handled in AuthProvider.logout,
        // which still has the token the server needs.
        PushNotificationService.instance.registerDevice();
      } else {
        _notifications = [];
        notifyListeners();
      }
    });
  }

  /// The server pushes the signed-in user's notifications down the tracking
  /// socket, so an open app updates without polling.
  void _listenForPushes() {
    _pushSubscription = TrackingSocket.instance.notifications.listen((row) {
      final incoming = NotificationModel.fromApiMap(row);
      if (incoming.id.isEmpty) return;

      final index = _notifications.indexWhere((n) => n.id == incoming.id);
      if (index >= 0) {
        _notifications[index] = incoming;
      } else {
        _notifications.insert(0, incoming);
        // Raises in-app banner
        _newNotificationStreamController.add(incoming);

        // Raises native OS push notification alert with sound & vibration
        LocalNotificationService.instance.showNotification(
          id: incoming.id.hashCode,
          title: incoming.title,
          body: incoming.body,
          payload: incoming.bookingId,
        );
      }
      notifyListeners();
    });
  }

  /// Loads the signed-in user's notifications. The server identifies the user
  /// from the auth token, so there's nothing to pass.
  Future<void> fetchNotifications() async {
    _isLoading = true;
    _errorMessage = null;
    notifyListeners();

    final res = await ApiClient.instance.get('/api/notifications');

    if (res.isSuccess && res.data is List) {
      _notifications = (res.data as List)
          .whereType<Map<String, dynamic>>()
          .map(NotificationModel.fromApiMap)
          .toList();
      // A successful fetch proves we're signed in, so the socket can connect
      // and start pushing.
      TrackingSocket.instance.connect();
    } else if (res.statusCode == 401) {
      // Not signed in yet; an empty bell is the right answer, not an error.
      _notifications = [];
    } else {
      debugPrint('Error fetching notifications: ${res.errorMessage}');
      _errorMessage = res.errorMessage ?? 'Failed to load notifications';
    }

    _isLoading = false;
    notifyListeners();
  }

  /// Mark single notification as read
  Future<void> markAsRead(String notificationId) async {
    final index = _notifications.indexWhere((n) => n.id == notificationId);
    if (index != -1 && !_notifications[index].isRead) {
      _notifications[index] = _notifications[index].copyWith(isRead: true);
      notifyListeners();

      final res = await ApiClient.instance.patch(
        '/api/notifications/$notificationId/read',
      );
      if (!res.isSuccess) {
        debugPrint('Error marking notification as read: ${res.errorMessage}');
      }
    }
  }

  /// Mark all notifications as read
  Future<void> markAllAsRead() async {
    final hasUnread = _notifications.any((n) => !n.isRead);
    if (!hasUnread) return;

    _notifications = _notifications
        .map((n) => n.copyWith(isRead: true))
        .toList();
    notifyListeners();

    final res = await ApiClient.instance.patch('/api/notifications/read-all');
    if (!res.isSuccess) {
      debugPrint('Error marking all notifications as read: ${res.errorMessage}');
    }
  }

  /// Delete a single notification
  Future<void> deleteNotification(String notificationId) async {
    _notifications.removeWhere((n) => n.id == notificationId);
    notifyListeners();

    final res = await ApiClient.instance.delete(
      '/api/notifications/$notificationId',
    );
    if (!res.isSuccess) {
      debugPrint('Error deleting notification: ${res.errorMessage}');
    }
  }

  /// Clear all notifications for user
  Future<void> clearAll() async {
    _notifications.clear();
    notifyListeners();

    final res = await ApiClient.instance.delete('/api/notifications');
    if (!res.isSuccess) {
      debugPrint('Error clearing all notifications: ${res.errorMessage}');
    }
  }

  @override
  void dispose() {
    _pushSubscription?.cancel();
    _newNotificationStreamController.close();
    super.dispose();
  }
}
