/// Postgres returns NUMERIC columns as strings, so money fields arrive from the
/// API as either a number or a string.
double? parseNumeric(dynamic value) {
  if (value is num) return value.toDouble();
  if (value is String) return double.tryParse(value);
  return null;
}

class PricingConfig {
  final String id;
  final String serviceType;
  final String name;
  final double basePrice;
  final double enclosedAddon;
  final double insuranceRate;

  PricingConfig({
    required this.id,
    required this.serviceType,
    required this.name,
    required this.basePrice,
    required this.enclosedAddon,
    required this.insuranceRate,
  });

  factory PricingConfig.fromJson(Map<String, dynamic> json) {
    return PricingConfig(
      id: json['id']?.toString() ?? '',
      serviceType: json['service_type'] ?? '',
      name: json['name'] ?? '',
      basePrice: parseNumeric(json['base_price']) ?? 0,
      enclosedAddon: parseNumeric(json['enclosed_addon']) ?? 0,
      insuranceRate: parseNumeric(json['insurance_rate']) ?? 0,
    );
  }
}
