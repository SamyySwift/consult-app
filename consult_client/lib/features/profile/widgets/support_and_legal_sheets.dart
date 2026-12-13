import 'package:flutter/cupertino.dart' show CupertinoIcons;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../core/constants/app_constants.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/utils/links.dart';
import '../../../core/widgets/surface.dart';

/// Modal bottom sheet displaying customer support contact channels:
/// Email and Direct Phone lines (with click-to-call and click-to-copy).
void showContactSupportSheet(BuildContext context) {
  showModalBottomSheet(
    context: context,
    backgroundColor: Colors.transparent,
    isScrollControlled: true,
    builder: (ctx) => const _ContactSupportSheet(),
  );
}

class _ContactSupportSheet extends StatelessWidget {
  const _ContactSupportSheet();

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: context.colors.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
        border: Border.all(color: Colors.white.withValues(alpha: 0.1)),
      ),
      padding: EdgeInsets.fromLTRB(
        24,
        14,
        24,
        MediaQuery.paddingOf(context).bottom + 24,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Drag handle
          Center(
            child: Container(
              width: 38,
              height: 4,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.2),
                borderRadius: BorderRadius.circular(2),
              ),
            ),
          ),
          const SizedBox(height: 20),

          // Title
          Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  color: context.colors.accent.withValues(alpha: 0.15),
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  CupertinoIcons.headphones,
                  color: context.colors.accent,
                  size: 22,
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Contact Support',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w700,
                        color: Colors.white,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Our team is available 24/7 to assist you',
                      style: TextStyle(
                        fontSize: 13,
                        color: Colors.white.withValues(alpha: 0.6),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),

          const SizedBox(height: 24),

          // Email support
          _ContactTile(
            icon: CupertinoIcons.envelope_fill,
            label: 'Email Support',
            value: AppConstants.supportEmail,
            actionIcon: CupertinoIcons.paperplane_fill,
            onAction: () => openLink(
              context,
              Uri(
                scheme: 'mailto',
                path: AppConstants.supportEmail,
                query: 'subject=Full Speed Logistics Support Inquiry',
              ),
            ),
          ),

          const SizedBox(height: 12),

          // Phone 1
          _ContactTile(
            icon: CupertinoIcons.phone_fill,
            label: 'Primary Support Line',
            value: AppConstants.supportPhone1,
            actionIcon: CupertinoIcons.phone_fill,
            onAction: () => openLink(
              context,
              Uri(scheme: 'tel', path: AppConstants.supportPhone1.replaceAll(' ', '')),
            ),
          ),

          const SizedBox(height: 12),

          // Phone 2
          _ContactTile(
            icon: CupertinoIcons.phone_fill,
            label: 'Secondary Support Line',
            value: AppConstants.supportPhone2,
            actionIcon: CupertinoIcons.phone_fill,
            onAction: () => openLink(
              context,
              Uri(scheme: 'tel', path: AppConstants.supportPhone2.replaceAll(' ', '')),
            ),
          ),
        ],
      ),
    );
  }
}

class _ContactTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final String value;
  final IconData actionIcon;
  final VoidCallback onAction;

  const _ContactTile({
    required this.icon,
    required this.label,
    required this.value,
    required this.actionIcon,
    required this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return SurfaceCard(
      radius: 20,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      child: Row(
        children: [
          IconTile(icon: icon, radius: 12, size: 40, iconSize: 18),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                    color: Colors.white.withValues(alpha: 0.55),
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  value,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: Colors.white,
                  ),
                ),
              ],
            ),
          ),
          IconButton(
            tooltip: 'Copy',
            icon: Icon(
              CupertinoIcons.doc_on_doc_fill,
              size: 16,
              color: Colors.white.withValues(alpha: 0.5),
            ),
            onPressed: () {
              Clipboard.setData(ClipboardData(text: value));
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(content: Text('Copied $value to clipboard')),
              );
            },
          ),
          IconButton(
            tooltip: 'Open',
            icon: Icon(actionIcon, size: 18, color: context.colors.accent),
            onPressed: onAction,
          ),
        ],
      ),
    );
  }
}

/// Generic sheet to display in-app legal docs (Terms of Service, Privacy Policy, About).
void showLegalDocumentSheet(
  BuildContext context, {
  required String title,
  required IconData icon,
  required List<LegalSection> sections,
}) {
  showModalBottomSheet(
    context: context,
    backgroundColor: Colors.transparent,
    isScrollControlled: true,
    builder: (ctx) => _LegalDocumentSheet(
      title: title,
      icon: icon,
      sections: sections,
    ),
  );
}

class LegalSection {
  final String heading;
  final String body;
  const LegalSection(this.heading, this.body);
}

class _LegalDocumentSheet extends StatelessWidget {
  final String title;
  final IconData icon;
  final List<LegalSection> sections;

  const _LegalDocumentSheet({
    required this.title,
    required this.icon,
    required this.sections,
  });

  @override
  Widget build(BuildContext context) {
    final bottomPadding = MediaQuery.paddingOf(context).bottom;

    return DraggableScrollableSheet(
      initialChildSize: 0.85,
      maxChildSize: 0.95,
      minChildSize: 0.5,
      builder: (ctx, scrollController) {
        return Container(
          decoration: BoxDecoration(
            color: context.colors.background,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
            border: Border.all(color: Colors.white.withValues(alpha: 0.1)),
          ),
          child: Column(
            children: [
              const SizedBox(height: 12),
              Center(
                child: Container(
                  width: 38,
                  height: 4,
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(24, 18, 20, 14),
                child: Row(
                  children: [
                    Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: context.colors.accent.withValues(alpha: 0.15),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(icon, color: context.colors.accent, size: 20),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Text(
                        title,
                        style: const TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w700,
                          color: Colors.white,
                        ),
                      ),
                    ),
                    IconButton(
                      icon: const Icon(CupertinoIcons.xmark, color: Colors.white70),
                      onPressed: () => Navigator.of(ctx).pop(),
                    ),
                  ],
                ),
              ),
              const Divider(color: Colors.white12, height: 1),
              Expanded(
                child: ListView.builder(
                  controller: scrollController,
                  padding: EdgeInsets.fromLTRB(24, 20, 24, bottomPadding + 32),
                  itemCount: sections.length,
                  itemBuilder: (ctx, i) {
                    final section = sections[i];
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 22),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          if (section.heading.isNotEmpty) ...[
                            Text(
                              section.heading,
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w700,
                                color: context.colors.accentLight,
                              ),
                            ),
                            const SizedBox(height: 8),
                          ],
                          Text(
                            section.body,
                            style: TextStyle(
                              fontSize: 13,
                              height: 1.6,
                              color: Colors.white.withValues(alpha: 0.78),
                            ),
                          ),
                        ],
                      ),
                    );
                  },
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

// ── Built-in Document Content ───────────────────────────────────────────────

void showTermsOfService(BuildContext context) {
  showLegalDocumentSheet(
    context,
    title: 'Terms of Service',
    icon: CupertinoIcons.doc_text_fill,
    sections: const [
      LegalSection(
        '1. Agreement to Terms',
        'By using the Full Speed Logistics mobile application and related transportation services, you agree to comply with and be bound by these Terms of Service. If you do not agree to these terms, please do not use our service.',
      ),
      LegalSection(
        '2. Vehicle Transport Services',
        'Full Speed Logistics provides automotive logistics, vehicle towing, open haulage, and enclosed carrier transport services across Nigeria. We verify vehicles before transport and inspect condition upon pickup and delivery.',
      ),
      LegalSection(
        '3. Booking & Payment',
        'All bookings must be confirmed through the platform. Rates are calculated based on vehicle class, route distance, selected service speed (Standard, Express, White Glove), and optional enclosed transport. Payment is securely processed via Paystack. Bookings are only dispatched upon successful payment confirmation.',
      ),
      LegalSection(
        '4. Client Responsibilities',
        'The client warrants that the vehicle being transported is legally owned or authorized for transit, free of hazardous or prohibited cargo, and that accurate vehicle details, ownership documents, and contact details are provided.',
      ),
      LegalSection(
        '5. Insurance & Liability',
        'Full Speed Logistics offers comprehensive goods-in-transit insurance for covered vehicle journeys. If selected, claims are processed in accordance with the underwriter\'s evaluation of verified damage incurred strictly during transit.',
      ),
      LegalSection(
        '6. Cancellation & Refunds',
        'Bookings may be cancelled prior to driver dispatch. Once a driver has been dispatched or pickup has commenced, cancellation fees may apply in accordance with operational expenses incurred.',
      ),
      LegalSection(
        '7. Contact Information',
        'For inquiries regarding these Terms, contact us at hello@fullspeed-logistics.com or call +234 909 610 2602 / +234 806 486 1039.',
      ),
    ],
  );
}

void showPrivacyPolicy(BuildContext context) {
  showLegalDocumentSheet(
    context,
    title: 'Privacy Policy',
    icon: CupertinoIcons.hand_raised_fill,
    sections: const [
      LegalSection(
        '1. Information We Collect',
        'We collect information you provide directly, including your name, email address, phone number, vehicle details (make, model, year, VIN, vehicle documents), pickup and delivery addresses, and payment transaction references.',
      ),
      LegalSection(
        '2. Real-Time Location Data',
        'To enable live shipment tracking, accurate arrival estimates, and proof-of-delivery confirmation, our platform monitors transit coordinates between origin and destination points.',
      ),
      LegalSection(
        '3. How We Use Information',
        'We use your data strictly to arrange vehicle transport, process payments securely, notify you of transit milestones, deliver handover records and waybills, prevent fraudulent activities, and provide customer support.',
      ),
      LegalSection(
        '4. Data Sharing & Security',
        'We do not sell your personal data. We share only necessary job parameters with assigned transport drivers. Financial transactions are tokenized and processed through PCI-DSS certified payment gateway (Paystack).',
      ),
      LegalSection(
        '5. Data Retention',
        'Your profile data, digital waybills, and handover documents are retained in your secure garage to enable vehicle ownership and transit record keeping.',
      ),
      LegalSection(
        '6. Your Rights',
        'You may request access to, correction of, or deletion of your personal account data by writing to hello@fullspeed-logistics.com.',
      ),
    ],
  );
}

void showAboutFullSpeedLogistics(BuildContext context) {
  showLegalDocumentSheet(
    context,
    title: 'About Full Speed Logistics',
    icon: CupertinoIcons.info_circle_fill,
    sections: const [
      LegalSection(
        'Who We Are',
        'Full Speed Logistics is Nigeria’s premier technology-driven automotive logistics company. We specialize in safe, timely, and fully insured vehicle relocation across nationwide routes.',
      ),
      LegalSection(
        'Our Fleet & Capabilities',
        'From luxury sedans and family SUVs to commercial trucks and fleet movements, we offer both Open Transport and specialized Enclosed Multi-Car Carriers for high-value and exotic vehicles.',
      ),
      LegalSection(
        'Real-Time Transparency',
        'Every vehicle booked on Full Speed Logistics is actively tracked with live GPS telemetry, digital pickup condition reports, photographic damage audits, and cryptographic proof-of-handover delivery receipts.',
      ),
      LegalSection(
        'Headquarters & Operations',
        'Lagos & Abuja, Nigeria.\nEmail: hello@fullspeed-logistics.com\nPhone: +234 909 610 2602 / +234 806 486 1039\nVersion: 1.0.0',
      ),
    ],
  );
}
