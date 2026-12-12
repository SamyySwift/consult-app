import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart' show CupertinoIcons;
import 'package:provider/provider.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/custom_text_field.dart';
import '../../../core/widgets/glass.dart';
import '../../auth/providers/auth_provider.dart';

/// Asks for the details a social sign-in doesn't give us.
///
/// Sign in with Apple sends a name only on the first authorization and never a
/// phone number, and Google never sends a phone either, so an account can
/// reach us as "Apple User" with no way to contact them. A driver collecting a
/// vehicle needs a real name and a number that rings.
///
/// Returns true when the profile was saved.
Future<bool> showCompleteProfileSheet(
  BuildContext context, {
  /// When true there is no way past it other than saving or backing out of
  /// the action that needed the details - used at checkout, where a booking
  /// cannot be dispatched without a contact number.
  bool mandatory = false,
}) async {
  final saved = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    isDismissible: !mandatory,
    enableDrag: !mandatory,
    backgroundColor: Colors.transparent,
    builder: (ctx) => _CompleteProfileSheet(mandatory: mandatory),
  );
  return saved ?? false;
}

class _CompleteProfileSheet extends StatefulWidget {
  final bool mandatory;
  const _CompleteProfileSheet({required this.mandatory});

  @override
  State<_CompleteProfileSheet> createState() => _CompleteProfileSheetState();
}

class _CompleteProfileSheetState extends State<_CompleteProfileSheet> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _first;
  late final TextEditingController _last;
  late final TextEditingController _phone;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final user = context.read<AuthProvider>().user;
    // Don't prefill the placeholder names - the person would have to delete
    // "Apple" before typing their own.
    const placeholders = {'Apple', 'Google', 'User'};
    final first = user?.firstName.trim() ?? '';
    final last = user?.lastName.trim() ?? '';
    _first = TextEditingController(
      text: placeholders.contains(first) ? '' : first,
    );
    _last = TextEditingController(
      text: placeholders.contains(last) ? '' : last,
    );
    _phone = TextEditingController(text: user?.phone.trim() ?? '');
  }

  @override
  void dispose() {
    _first.dispose();
    _last.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _saving = true;
      _error = null;
    });

    final ok = await context.read<AuthProvider>().updateProfile(
      firstName: _first.text.trim(),
      lastName: _last.text.trim(),
      phone: _phone.text.trim(),
    );

    if (!mounted) return;
    if (ok) {
      Navigator.pop(context, true);
    } else {
      setState(() {
        _saving = false;
        _error = 'Could not save your details. Please try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.viewInsetsOf(context).bottom;

    return Padding(
      padding: EdgeInsets.only(bottom: bottom),
      child: PopScope(
        canPop: !widget.mandatory && !_saving,
        child: Container(
          decoration: const BoxDecoration(
            color: Color(0xF5101211),
            borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
          ),
          padding: EdgeInsets.fromLTRB(
            24,
            14,
            24,
            MediaQuery.paddingOf(context).bottom + 24,
          ),
          child: Form(
            key: _formKey,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 40,
                  height: 4,
                  margin: const EdgeInsets.only(bottom: 20),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
                Icon(
                  CupertinoIcons.person_crop_circle_badge_checkmark,
                  size: 34,
                  color: context.colors.accent,
                ),
                const SizedBox(height: 12),
                const Text(
                  'Complete your profile',
                  style: TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                    color: Colors.white,
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  widget.mandatory
                      ? 'We need a name and a phone number before we can '
                            'dispatch a driver to collect your vehicle.'
                      : 'Add your name and phone number so your driver can '
                            'reach you when collecting your vehicle.',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 14,
                    height: 1.45,
                    color: Colors.white.withValues(alpha: 0.65),
                  ),
                ),
                const SizedBox(height: 22),
                CustomTextField(
                  label: 'First name',
                  controller: _first,
                  textInputAction: TextInputAction.next,
                  autofillHints: const [AutofillHints.givenName],
                  validator: (v) => (v == null || v.trim().isEmpty)
                      ? 'Enter your first name'
                      : null,
                ),
                const SizedBox(height: 14),
                CustomTextField(
                  label: 'Last name',
                  controller: _last,
                  textInputAction: TextInputAction.next,
                  autofillHints: const [AutofillHints.familyName],
                  validator: (v) => (v == null || v.trim().isEmpty)
                      ? 'Enter your last name'
                      : null,
                ),
                const SizedBox(height: 14),
                CustomTextField(
                  label: 'Phone number',
                  hint: '+234 800 000 0000',
                  controller: _phone,
                  keyboardType: TextInputType.phone,
                  textInputAction: TextInputAction.done,
                  autofillHints: const [AutofillHints.telephoneNumber],
                  validator: (v) {
                    final digits = (v ?? '').replaceAll(RegExp(r'[^0-9]'), '');
                    if (digits.length < 10) return 'Enter a valid phone number';
                    return null;
                  },
                ),
                if (_error != null) ...[
                  const SizedBox(height: 12),
                  Text(
                    _error!,
                    style: TextStyle(
                      fontSize: 13,
                      color: context.colors.error,
                    ),
                  ),
                ],
                const SizedBox(height: 22),
                Row(
                  children: [
                    if (!widget.mandatory) ...[
                      Expanded(
                        child: GestureDetector(
                          onTap: _saving
                              ? null
                              : () => Navigator.pop(context, false),
                          child: GlassPill(
                            padding: const EdgeInsets.symmetric(vertical: 15),
                            child: const Center(
                              child: Text(
                                'Later',
                                style: TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w600,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                    ],
                    Expanded(
                      child: GestureDetector(
                        onTap: _saving ? null : _save,
                        child: Container(
                          padding: const EdgeInsets.symmetric(vertical: 15),
                          decoration: BoxDecoration(
                            color: context.colors.accent,
                            borderRadius: BorderRadius.circular(999),
                          ),
                          child: Center(
                            child: _saving
                                ? const SizedBox(
                                    width: 18,
                                    height: 18,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: Colors.black,
                                    ),
                                  )
                                : const Text(
                                    'Save',
                                    style: TextStyle(
                                      fontSize: 15,
                                      fontWeight: FontWeight.w700,
                                      color: Colors.black,
                                    ),
                                  ),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
