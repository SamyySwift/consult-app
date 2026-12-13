import 'package:flutter/material.dart';
import '../../../core/network/api_client.dart';
import '../models/pricing_model.dart';

class PricingProvider extends ChangeNotifier {
  List<PricingConfig> _pricingConfigs = [];
  bool _isLoading = false;
  String? _error;
  double _insurancePercentage = 1.5;

  List<PricingConfig> get pricingConfigs => _pricingConfigs;
  bool get isLoading => _isLoading;
  String? get error => _error;

  /// Admin-configured insurance fee as a percentage of vehicle worth.
  double get insurancePercentage => _insurancePercentage;

  PricingProvider() {
    _fetchPricingConfig();
    _fetchInsurancePercentage();
  }

  Future<void> _fetchInsurancePercentage() async {
    final res = await ApiClient.instance.get('/api/bookings/settings');
    final pct = res.isSuccess && res.data is Map
        ? parseNumeric(res.data['insurance_percentage'])
        : null;
    if (pct != null && pct >= 0) {
      _insurancePercentage = pct;
      notifyListeners();
    }
  }

  Future<void> _fetchPricingConfig() async {
    _isLoading = true;
    _error = null;
    notifyListeners();

    try {
      // Same table the admin dashboard edits, so a price change there reaches
      // the wizard on the next launch.
      final res = await ApiClient.instance.get('/api/bookings/pricing');

      if (res.isSuccess && res.data is List) {
        _pricingConfigs = (res.data as List)
            .whereType<Map<String, dynamic>>()
            .map(PricingConfig.fromJson)
            .toList();
      } else {
        // Every caller falls back to a built-in price, so a failure here leaves
        // the wizard usable rather than empty.
        _error = res.errorMessage ?? 'Failed to load pricing';
      }
    } catch (e) {
      // A malformed row must never leave the wizard stuck on its spinner.
      debugPrint('Pricing parse error: $e');
      _error = 'Failed to load pricing';
    } finally {
      _isLoading = false;
      notifyListeners();
    }
  }
  
  PricingConfig? getConfigForServiceType(String serviceType) {
    try {
      return _pricingConfigs.firstWhere((c) => c.serviceType == serviceType);
    } catch (e) {
      return null;
    }
  }
  
  Future<void> refreshPricing() async {
    await Future.wait([_fetchPricingConfig(), _fetchInsurancePercentage()]);
  }
}
