import '../../../core/network/api_client.dart';

class PaymentSession {
  final String authorizationUrl;
  final String reference;
  final String callbackUrl;
  const PaymentSession({
    required this.authorizationUrl,
    required this.reference,
    required this.callbackUrl,
  });
}

/// Talks to our backend, which holds the Paystack secret key. The app never
/// sees a secret and never decides the amount; the server charges the
/// booking's stored total.
class PaymentService {
  PaymentService._();
  static final PaymentService instance = PaymentService._();

  /// [channel] is one of `card`, `bank_transfer`, `ussd`.
  Future<({PaymentSession? session, String? error})> initialize({
    required String bookingId,
    required String channel,
  }) async {
    final res = await ApiClient.instance.post('/api/payments/initialize', {
      'bookingId': bookingId,
      'channel': channel,
    });
    if (res.isSuccess && res.data is Map) {
      final d = res.data as Map;
      return (
        session: PaymentSession(
          authorizationUrl: d['authorizationUrl'] as String,
          reference: d['reference'] as String,
          callbackUrl: d['callbackUrl'] as String,
        ),
        error: null,
      );
    }
    return (session: null, error: res.errorMessage ?? 'Could not start payment');
  }

  /// Asks the server to confirm the charge with Paystack.
  Future<({bool paid, String? message})> verify(String reference) async {
    final res = await ApiClient.instance
        .get('/api/payments/verify/${Uri.encodeComponent(reference)}');
    if (res.isSuccess && res.data is Map) {
      final d = res.data as Map;
      return (paid: d['paid'] == true, message: d['message'] as String?);
    }
    return (paid: false, message: res.errorMessage);
  }
}
