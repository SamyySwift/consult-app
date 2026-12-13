import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart' show CupertinoIcons;
import 'package:provider/provider.dart';
import '../providers/booking_provider.dart';
import '../models/booking_model.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/utils/formatters.dart';
import '../../../../core/widgets/custom_button.dart';
import '../providers/pricing_provider.dart';

class Step3ServiceType extends StatefulWidget {
  final VoidCallback onNext;
  const Step3ServiceType({super.key, required this.onNext});

  @override
  State<Step3ServiceType> createState() => _Step3ServiceTypeState();
}

class _Step3ServiceTypeState extends State<Step3ServiceType> {
  late ServiceType _selectedService;
  late TransportMode _selectedMode;

  @override
  void initState() {
    super.initState();
    final draft = context.read<BookingProvider>().draft;
    _selectedService = draft.serviceType;
    _selectedMode = draft.transportMode;
  }

  void _submit(BuildContext context) {
    final pricingProvider = context.read<PricingProvider>();
    final standardConfig = pricingProvider.getConfigForServiceType('standard');
    
    double basePrice = 75000;
    if (_selectedService == ServiceType.express) {
      final p = pricingProvider.getConfigForServiceType('express')?.basePrice;
      basePrice = (p != null && p > 0) ? p : 120000;
    } else if (_selectedService == ServiceType.whiteGlove) {
      final p = pricingProvider.getConfigForServiceType('whiteGlove')?.basePrice;
      basePrice = (p != null && p > 0) ? p : 200000;
    } else {
      final p = standardConfig?.basePrice;
      basePrice = (p != null && p > 0) ? p : 75000;
    }
    
    double enclosedAddon = 0;
    if (_selectedMode == TransportMode.enclosed) {
      final addon = standardConfig?.enclosedAddon;
      enclosedAddon = (addon != null && addon > 0) ? addon : 30000;
    }

    context.read<BookingProvider>()
      ..updateServiceType(_selectedService, basePrice)
      ..updateTransportMode(_selectedMode, enclosedAddon);
    widget.onNext();
  }

  @override
  Widget build(BuildContext context) {
    final pricingProvider = context.watch<PricingProvider>();
    
    if (pricingProvider.isLoading) {
      return const Center(child: CircularProgressIndicator());
    }

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(24, 20, 24, 48),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _SectionHeader(
            icon: CupertinoIcons.cube_box_fill,
            title: 'Service Type',
            subtitle: 'Choose the shipping speed and transport method',
          ),

          SizedBox(height: 28),

          Text('Shipping Speed', style: _labelStyle(context)),
          SizedBox(height: 12),

          ..._serviceOptions(context).map((opt) {
            final isSelected = _selectedService == opt.type;
            return GestureDetector(
              onTap: () => setState(() => _selectedService = opt.type),
              child: AnimatedContainer(
                duration: Duration(milliseconds: 200),
                margin: EdgeInsets.only(bottom: 12),
                padding: EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: isSelected ? context.colors.accent.withValues(alpha: 0.05) : context.colors.surface,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(
                    color: isSelected ? context.colors.accent : context.colors.border,
                    width: isSelected ? 2 : 1,
                  ),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 46,
                      height: 46,
                      decoration: BoxDecoration(
                        color: isSelected
                            ? context.colors.accent.withValues(alpha: 0.12)
                            : context.colors.surfaceVariant,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(opt.icon, color: isSelected ? context.colors.accent : context.colors.textSecondary, size: 24),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Wrap(
                            crossAxisAlignment: WrapCrossAlignment.center,
                            spacing: 6,
                            runSpacing: 4,
                            children: [
                              Text(
                                opt.name,
                                style: TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w600,
                                  color: isSelected ? context.colors.accent : context.colors.textPrimary,
                                ),
                              ),
                              if (opt.badge != null)
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                                  decoration: BoxDecoration(
                                    color: opt.badgeColor,
                                    borderRadius: BorderRadius.circular(20),
                                  ),
                                  child: Text(
                                    opt.badge!,
                                    style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: Colors.white),
                                  ),
                                ),
                            ],
                          ),
                          const SizedBox(height: 4),
                          Text(opt.subtitle, style: TextStyle(fontSize: 12, color: context.colors.textSecondary)),
                          const SizedBox(height: 4),
                          Text(
                            opt.eta,
                            style: TextStyle(fontSize: 11, color: context.colors.textLight),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 115),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: Alignment.centerRight,
                            child: Text(
                              formatNaira(opt.price),
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w700,
                                color: isSelected ? context.colors.accent : context.colors.textPrimary,
                              ),
                            ),
                          ),
                          if (isSelected) ...[
                            const SizedBox(height: 4),
                            Icon(CupertinoIcons.checkmark_circle_fill, color: context.colors.accent, size: 18),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            );
          }),

          const SizedBox(height: 24),

          Text('Transport Method', style: _labelStyle(context)),
          const SizedBox(height: 12),

          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _TransportChip(
                  label: 'Open Transport',
                  icon: CupertinoIcons.car_fill,
                  description: 'Standard method, vehicle exposed',
                  isSelected: _selectedMode == TransportMode.open,
                  extraCost: 0,
                  onTap: () => setState(() => _selectedMode = TransportMode.open),
                ),
                const SizedBox(width: 12),
                _TransportChip(
                  label: 'Enclosed Transport',
                  icon: CupertinoIcons.archivebox_fill,
                  description: 'Protected container, maximum safety',
                  isSelected: _selectedMode == TransportMode.enclosed,
                  extraCost: () {
                    final addon = pricingProvider.getConfigForServiceType('standard')?.enclosedAddon;
                    return (addon != null && addon > 0) ? addon : 30000.0;
                  }(),
                  onTap: () => setState(() => _selectedMode = TransportMode.enclosed),
                ),
              ],
            ),
          ),

          const SizedBox(height: 32),

          CustomButton(label: 'Continue', onPressed: () => _submit(context)),
          const SizedBox(height: 24),
        ],
      ),
    );
  }
}

TextStyle _labelStyle(BuildContext context) => TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: context.colors.textPrimary);

List<_ServiceOption> _serviceOptions(BuildContext context) {
  final pricingProvider = context.read<PricingProvider>();
  
  final standardPrice = () {
    final p = pricingProvider.getConfigForServiceType('standard')?.basePrice;
    return (p != null && p > 0) ? p : 75000.0;
  }();

  final expressPrice = () {
    final p = pricingProvider.getConfigForServiceType('express')?.basePrice;
    return (p != null && p > 0) ? p : 120000.0;
  }();

  final whiteGlovePrice = () {
    final p = pricingProvider.getConfigForServiceType('whiteGlove')?.basePrice;
    return (p != null && p > 0) ? p : 200000.0;
  }();

  return [
    _ServiceOption(
      type: ServiceType.standard,
      name: 'Standard',
      subtitle: 'Reliable delivery at the best price',
      eta: '5–7 business days',
      icon: CupertinoIcons.car_fill,
      price: standardPrice,
      badge: null,
      badgeColor: null,
    ),
    _ServiceOption(
      type: ServiceType.express,
      name: 'Express',
      subtitle: 'Faster delivery with priority handling',
      eta: '2–3 business days',
      icon: CupertinoIcons.bolt_fill,
      price: expressPrice,
      badge: 'POPULAR',
      badgeColor: context.colors.accent,
    ),
    _ServiceOption(
      type: ServiceType.whiteGlove,
      name: 'White Glove',
      subtitle: 'Premium door-to-door, full inspection',
      eta: '1–2 business days',
      icon: CupertinoIcons.star_fill,
      price: whiteGlovePrice,
      badge: 'PREMIUM',
      badgeColor: const Color(0xFF8B5CF6),
    ),
  ];
}

class _ServiceOption {
  final ServiceType type;
  final String name;
  final String subtitle;
  final String eta;
  final IconData icon;
  final double price;
  final String? badge;
  final Color? badgeColor;

  _ServiceOption({
    required this.type,
    required this.name,
    required this.subtitle,
    required this.eta,
    required this.icon,
    required this.price,
    required this.badge,
    required this.badgeColor,
  });
}

class _TransportChip extends StatelessWidget {
  final String label;
  final IconData icon;
  final String description;
  final bool isSelected;
  final double extraCost;
  final VoidCallback onTap;

  const _TransportChip({
    required this.label,
    required this.icon,
    required this.description,
    required this.isSelected,
    required this.extraCost,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: GestureDetector(
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 200),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: isSelected ? context.colors.accent.withValues(alpha: 0.05) : context.colors.surface,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(
              color: isSelected ? context.colors.accent : context.colors.border,
              width: isSelected ? 2 : 1,
            ),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Column(
                children: [
                  Icon(icon, color: isSelected ? context.colors.accent : context.colors.textSecondary, size: 28),
                  const SizedBox(height: 8),
                  Text(
                    label,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: isSelected ? context.colors.accent : context.colors.textPrimary,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    description,
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 11, color: context.colors.textSecondary),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Column(
                children: [
                  if (extraCost > 0)
                    FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        '+${formatNaira(extraCost)}',
                        style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: context.colors.accent),
                      ),
                    )
                  else
                    const SizedBox(height: 14),
                  const SizedBox(height: 6),
                  if (isSelected)
                    Icon(CupertinoIcons.checkmark_circle_fill, color: context.colors.accent, size: 18)
                  else
                    const SizedBox(height: 18),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  final IconData icon;
  final String title;
  final String subtitle;

  const _SectionHeader({required this.icon, required this.title, required this.subtitle});

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 44,
          height: 44,
          decoration: BoxDecoration(color: context.colors.accent.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
          child: Icon(icon, color: context.colors.accent, size: 24),
        ),
        SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(title, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: context.colors.textPrimary)),
              Text(subtitle, style: TextStyle(fontSize: 13, color: context.colors.textSecondary)),
            ],
          ),
        ),
      ],
    );
  }
}
