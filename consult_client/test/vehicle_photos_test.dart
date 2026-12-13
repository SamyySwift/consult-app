import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:consult_logistics/features/booking/models/booking_model.dart';
import 'package:consult_logistics/features/booking/providers/booking_provider.dart';

/// A booking row as `GET /api/bookings` serialises it, with the JSONB
/// `vehicle_photos` column rendered as a JSON array of upload URLs.
const _wireRow = '''
{
  "id": "3f0a1b2c-1111-4222-8333-444455556666",
  "user_id": "b0000000-0000-0000-0000-000000000001",
  "pickup_address": "Lagos, Nigeria",
  "dropoff_address": "Abuja, Nigeria",
  "service_type": "standard",
  "transport_mode": "open",
  "status": "pending",
  "document_paths": ["https://api.example.com/api/files/documents%2F1_a.pdf"],
  "vehicle_photos": [
    "https://api.example.com/api/files/vehicle-photos%2F1_a.jpg",
    "https://api.example.com/api/files/vehicle-photos%2F2_b.jpg"
  ]
}
''';

void main() {
  group('vehicle photos on the wire', () {
    test('parses the vehicle_photos column, keeping documents separate', () {
      final row = jsonDecode(_wireRow) as Map<String, dynamic>;
      final booking = BookingModel.fromApiMap(row);

      expect(booking.vehiclePhotos, hasLength(2));
      expect(
        booking.vehiclePhotos.first,
        'https://api.example.com/api/files/vehicle-photos%2F1_a.jpg',
      );
      expect(booking.documentPaths, hasLength(1));
    });

    test('a booking with no photos parses as an empty list, not null', () {
      final booking = BookingModel.fromApiMap({
        'id': 'x',
        'status': 'pending',
      });

      expect(booking.vehiclePhotos, isEmpty);
    });

    test('the draft sends its photos under vehicle_photos', () {
      final draft = BookingDraft()..vehiclePhotos = ['a.jpg', 'b.jpg'];

      expect(draft.toInsertMap('user-1')['vehicle_photos'], ['a.jpg', 'b.jpg']);
    });

    test('a draft with no photos still sends the key, as an empty list', () {
      expect(BookingDraft().toInsertMap('user-1')['vehicle_photos'], isEmpty);
    });
  });

  group('the $maxVehiclePhotos photo cap', () {
    late BookingProvider provider;

    setUp(() => provider = BookingProvider());
    tearDown(() => provider.dispose());

    test('accepts photos up to the cap and refuses the next one', () {
      for (var i = 0; i < maxVehiclePhotos; i++) {
        expect(provider.addVehiclePhoto('photo_$i.jpg'), isTrue);
        expect(provider.vehiclePhotoSlotsLeft, maxVehiclePhotos - i - 1);
      }

      expect(provider.addVehiclePhoto('one_too_many.jpg'), isFalse);
      expect(provider.draft.vehiclePhotos, hasLength(maxVehiclePhotos));
      expect(provider.draft.vehiclePhotos, isNot(contains('one_too_many.jpg')));
    });

    test('no photos is allowed: there is no minimum', () {
      expect(provider.draft.vehiclePhotos, isEmpty);
      expect(provider.vehiclePhotoSlotsLeft, maxVehiclePhotos);
    });

    test('removing a photo frees a slot again', () {
      for (var i = 0; i < maxVehiclePhotos; i++) {
        provider.addVehiclePhoto('photo_$i.jpg');
      }
      expect(provider.vehiclePhotoSlotsLeft, 0);

      provider.removeVehiclePhoto(0);

      expect(provider.vehiclePhotoSlotsLeft, 1);
      expect(provider.addVehiclePhoto('replacement.jpg'), isTrue);
      expect(provider.draft.vehiclePhotos, hasLength(maxVehiclePhotos));
      expect(provider.draft.vehiclePhotos, contains('replacement.jpg'));
    });

    test('the same photo is not attached twice', () {
      expect(provider.addVehiclePhoto('photo.jpg'), isTrue);
      expect(provider.addVehiclePhoto('photo.jpg'), isFalse);
      expect(provider.draft.vehiclePhotos, hasLength(1));
    });

    test('removing out of range is a no-op', () {
      provider.addVehiclePhoto('photo.jpg');

      provider.removeVehiclePhoto(7);
      provider.removeVehiclePhoto(-1);

      expect(provider.draft.vehiclePhotos, hasLength(1));
    });

    test('resetting the draft clears the photos', () {
      provider.addVehiclePhoto('photo.jpg');

      provider.resetDraft();

      expect(provider.draft.vehiclePhotos, isEmpty);
    });
  });
}
