import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:web_socket_channel/web_socket_channel.dart';
import '../constants/app_constants.dart';
import '../network/api_client.dart';

class DriverNotificationModel {
  final String id;
  final String title;
  final String body;
  final String? bookingId;
  final String type;
  final DateTime createdAt;
  bool isRead;

  DriverNotificationModel({
    required this.id,
    required this.title,
    required this.body,
    this.bookingId,
    required this.type,
    required this.createdAt,
    this.isRead = false,
  });

  factory DriverNotificationModel.fromJson(Map<String, dynamic> json) {
    return DriverNotificationModel(
      id: json['id']?.toString() ?? '',
      title: json['title']?.toString() ?? 'Notification',
      body: json['body']?.toString() ?? '',
      bookingId: json['booking_id']?.toString() ?? json['bookingId']?.toString(),
      type: json['type']?.toString() ?? 'general',
      createdAt: json['created_at'] != null
          ? DateTime.tryParse(json['created_at'].toString()) ?? DateTime.now()
          : DateTime.now(),
      isRead: json['is_read'] == true,
    );
  }
}

class DriverNotificationService {
  DriverNotificationService._();
  static final DriverNotificationService instance = DriverNotificationService._();

  final FlutterLocalNotificationsPlugin _localNotifications = FlutterLocalNotificationsPlugin();
  bool _initialized = false;

  WebSocketChannel? _channel;
  StreamSubscription? _socketSubscription;
  Timer? _reconnectTimer;
  bool _authenticated = false;

  final List<DriverNotificationModel> _notifications = [];
  final StreamController<DriverNotificationModel> _notificationStream =
      StreamController<DriverNotificationModel>.broadcast();

  List<DriverNotificationModel> get notifications => List.unmodifiable(_notifications);
  Stream<DriverNotificationModel> get onNotification => _notificationStream.stream;
  int get unreadCount => _notifications.where((n) => !n.isRead).length;
  bool get isAuthenticated => _authenticated;

  Future<void> initialize({void Function(NotificationResponse)? onSelectNotification}) async {
    if (_initialized) return;

    const androidSettings = AndroidInitializationSettings('@mipmap/ic_launcher');
    const darwinSettings = DarwinInitializationSettings(
      requestAlertPermission: true,
      requestBadgePermission: true,
      requestSoundPermission: true,
    );

    const initSettings = InitializationSettings(
      android: androidSettings,
      iOS: darwinSettings,
      macOS: darwinSettings,
    );

    try {
      await _localNotifications.initialize(
        settings: initSettings,
        onDidReceiveNotificationResponse: onSelectNotification,
      );
      _initialized = true;
      await requestPermissions();
    } catch (e) {
      debugPrint('DriverNotificationService local init error: $e');
    }

    // Connect socket if token is available
    connect();
  }

  Future<bool?> requestPermissions() async {
    try {
      final android = _localNotifications.resolvePlatformSpecificImplementation<
          AndroidFlutterLocalNotificationsPlugin>();
      if (android != null) {
        await android.requestNotificationsPermission();
      }

      final ios = _localNotifications.resolvePlatformSpecificImplementation<
          IOSFlutterLocalNotificationsPlugin>();
      if (ios != null) {
        return await ios.requestPermissions(
          alert: true,
          badge: true,
          sound: true,
        );
      }
    } catch (e) {
      debugPrint('Error requesting driver notification permissions: $e');
    }
    return true;
  }

  void connect() {
    final token = ApiClient.instance.token;
    if (token == null || token.isEmpty) return;
    if (_channel != null) return;

    final uri = Uri.parse('${AppConstants.wsBaseUrl}/ws/tracking');

    try {
      final channel = WebSocketChannel.connect(uri);
      _channel = channel;

      _socketSubscription = channel.stream.listen(
        _onSocketMessage,
        onError: (err) {
          debugPrint('Driver notification socket error: $err');
          _scheduleReconnect();
        },
        onDone: _scheduleReconnect,
        cancelOnError: true,
      );

      _send({'type': 'auth', 'token': token});
    } catch (e) {
      debugPrint('Driver notification socket connect failed: $e');
      _scheduleReconnect();
    }
  }

  void disconnect() {
    _reconnectTimer?.cancel();
    _reconnectTimer = null;
    _authenticated = false;
    _socketSubscription?.cancel();
    _socketSubscription = null;
    _channel?.sink.close();
    _channel = null;
  }

  void _scheduleReconnect() {
    _authenticated = false;
    _socketSubscription?.cancel();
    _socketSubscription = null;
    _channel = null;

    _reconnectTimer?.cancel();
    _reconnectTimer = Timer(const Duration(seconds: 5), () {
      connect();
    });
  }

  void _send(Map<String, dynamic> data) {
    try {
      _channel?.sink.add(jsonEncode(data));
    } catch (e) {
      debugPrint('Error sending message on driver socket: $e');
    }
  }

  void _onSocketMessage(dynamic raw) {
    try {
      final data = jsonDecode(raw.toString());
      if (data is! Map<String, dynamic>) return;

      final type = data['type']?.toString();
      if (type == 'auth_ok') {
        _authenticated = true;
        debugPrint('Driver notification socket authenticated successfully');
        return;
      }

      if (type == 'notification') {
        final notifMap = data['notification'] as Map<String, dynamic>?;
        if (notifMap != null) {
          final model = DriverNotificationModel.fromJson(notifMap);
          _notifications.insert(0, model);
          _notificationStream.add(model);

          // Show native OS push notification
          showNotification(
            id: model.id.hashCode,
            title: model.title,
            body: model.body,
            payload: model.bookingId,
          );
        }
      }
    } catch (e) {
      debugPrint('Error parsing driver socket message: $e');
    }
  }

  Future<void> showNotification({
    required int id,
    required String title,
    required String body,
    String? payload,
  }) async {
    if (!_initialized) {
      await initialize();
    }

    const androidDetails = AndroidNotificationDetails(
      'driver_notifications_channel',
      'Driver Job Notifications',
      channelDescription: 'Real-time alerts for new job assignments and cancellations',
      importance: Importance.max,
      priority: Priority.high,
      showWhen: true,
      enableVibration: true,
      playSound: true,
      icon: '@mipmap/ic_launcher',
    );

    const darwinDetails = DarwinNotificationDetails(
      presentAlert: true,
      presentBadge: true,
      presentSound: true,
    );

    const details = NotificationDetails(
      android: androidDetails,
      iOS: darwinDetails,
      macOS: darwinDetails,
    );

    try {
      await _localNotifications.show(
        id: id,
        title: title,
        body: body,
        notificationDetails: details,
        payload: payload,
      );
    } catch (e) {
      debugPrint('Error showing driver push notification: $e');
    }
  }
}
