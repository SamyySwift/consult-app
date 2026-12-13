import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:consult_logistics/features/notifications/models/notification_model.dart';

/// One row exactly as `GET /api/notifications` serialises it: the columns the
/// backend's RETURNING clause selects, with Postgres types as `res.json()`
/// renders them (timestamptz becomes an ISO-8601 string, boolean a JSON bool).
const _wireRow = '''
{
  "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "user_id": "b0000000-0000-0000-0000-000000000001",
  "booking_id": "3f0a1b2c-1111-4222-8333-444455556666",
  "title": "In transit",
  "body": "Your vehicle is on its way to the delivery address.",
  "type": "transit_update",
  "is_read": false,
  "created_at": "2026-10-20T09:15:30.123Z"
}
''';

void main() {
  test('parses a notification row as the API serialises it', () {
    final row = jsonDecode(_wireRow) as Map<String, dynamic>;
    final model = NotificationModel.fromApiMap(row);

    expect(model.id, '7c9e6679-7425-40de-944b-e07fc1f90ae7');
    expect(model.userId, 'b0000000-0000-0000-0000-000000000001');
    expect(model.bookingId, '3f0a1b2c-1111-4222-8333-444455556666');
    expect(model.title, 'In transit');
    expect(model.type, 'transit_update');
    expect(model.isRead, isFalse);
    expect(model.createdAt.toUtc(), DateTime.utc(2026, 10, 20, 9, 15, 30, 123));

    // The title drives the badge and icon, so the backend's status headings
    // have to keep landing on a real tag.
    expect(model.statusTag, 'IN TRANSIT');
  });

  test('every status heading the backend sends maps to a known tag', () {
    // Verbatim from STATUS_MESSAGES in backend/src/services/bookingNotifications.ts
    const headings = {
      'Driver assigned': 'ASSIGNED',
      'Vehicle picked up': 'PICKED UP',
      'In transit': 'IN TRANSIT',
      'Out for delivery': 'ARRIVING',
      'Delivered': 'DELIVERED',
    };

    headings.forEach((heading, expectedTag) {
      final model = NotificationModel.fromApiMap({
        'id': 'id-$heading',
        'user_id': 'u1',
        'title': heading,
        'body': '',
        'type': 'transit_update',
        'is_read': false,
        'created_at': '2026-10-20T09:15:30.000Z',
      });
      expect(model.statusTag, expectedTag, reason: 'heading "$heading"');
      expect(model.isRead, isFalse);
    });
  });

  test('a read row with no booking survives parsing', () {
    final model = NotificationModel.fromApiMap({
      'id': 'abc',
      'user_id': 'u1',
      'booking_id': null,
      'title': 'Delivered',
      'body': 'Your vehicle has been delivered.',
      'type': 'transit_update',
      'is_read': true,
      'created_at': '2026-10-20T09:15:30.000Z',
    });

    expect(model.bookingId, isNull);
    expect(model.isRead, isTrue);
  });
}
