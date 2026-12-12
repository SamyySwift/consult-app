import 'dart:typed_data';
import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart' show CupertinoIcons, CupertinoActivityIndicator;
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:provider/provider.dart';
import '../../auth/providers/auth_provider.dart';
import '../../booking/providers/booking_provider.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/constants/app_constants.dart';
import '../../../core/network/api_client.dart';
import '../../../core/utils/motion.dart';
import '../../../core/widgets/custom_button.dart';
import '../../../core/widgets/glass.dart';
import '../../../core/widgets/surface.dart';
import '../widgets/support_and_legal_sheets.dart';
import '../widgets/complete_profile_sheet.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Consumer2<AuthProvider, BookingProvider>(
      builder: (context, auth, bookingProv, _) {
        final user = auth.user;
        return Scaffold(
          backgroundColor: Colors.black,
          body: Stack(
            children: [
              const Positioned.fill(child: AuroraBackground()),
              CustomScrollView(
                slivers: [
                  SliverToBoxAdapter(child: GlassPageHeader(title: 'Profile')),

                  // A second way into the same prompt the home screen shows,
                  // for anyone who dismissed it with "Later".
                  if (auth.needsProfileCompletion)
                    SliverToBoxAdapter(
                      child: Padding(
                        padding: EdgeInsets.fromLTRB(24, 18, 24, 0),
                        child: GestureDetector(
                          onTap: () => showCompleteProfileSheet(context),
                          child: GlassContainer(
                            radius: 20,
                            tint: context.colors.accent,
                            padding: EdgeInsets.all(16),
                            child: Row(
                              children: [
                                Icon(
                                  CupertinoIcons
                                      .exclamationmark_circle_fill,
                                  size: 22,
                                  color: context.colors.accent,
                                ),
                                SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        'Complete your profile',
                                        style: TextStyle(
                                          fontSize: 15,
                                          fontWeight: FontWeight.w700,
                                          color: Colors.white,
                                        ),
                                      ),
                                      SizedBox(height: 3),
                                      Text(
                                        'Add your name and phone number so '
                                        'your driver can reach you.',
                                        style: TextStyle(
                                          fontSize: 12.5,
                                          height: 1.35,
                                          color: Colors.white
                                              .withValues(alpha: 0.6),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Icon(
                                  CupertinoIcons.chevron_right,
                                  size: 16,
                                  color: Colors.white.withValues(alpha: 0.4),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),

                  // Support and legal are not account based, so a guest can
                  // reach them here. Everything tied to a person is hidden
                  // until they sign in.
                  if (!auth.isLoggedIn)
                    SliverToBoxAdapter(
                      child: Padding(
                        padding: EdgeInsets.fromLTRB(24, 24, 24, 4),
                        child: GlassEmptyState(
                          icon: CupertinoIcons.person_crop_circle,
                          title: 'Not signed in',
                          subtitle:
                              'Sign in to manage your details, see your bookings '
                              'and track a vehicle.',
                          action: GlassPillButton(
                            icon: CupertinoIcons.arrow_right_circle_fill,
                            label: 'Sign In',
                            onTap: () async {
                              await auth.clearGuest();
                              if (context.mounted) {
                                context.go(AppConstants.routeLogin);
                              }
                            },
                          ),
                        ),
                      ),
                    ),

                  // ── Identity ─────────────────────────────────────────────
                  if (auth.isLoggedIn)
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: EdgeInsets.fromLTRB(24, 28, 24, 28),
                      child: Column(
                        children: [
                          GestureDetector(
                            onTap: () => _showEditProfile(context, auth),
                            child: Stack(
                              children: [
                                Container(
                                  width: 96,
                                  height: 96,
                                  decoration: BoxDecoration(
                                    shape: BoxShape.circle,
                                    color: context.colors.accent.withValues(
                                      alpha: 0.12,
                                    ),
                                    border: Border.all(
                                      color: context.colors.accent.withValues(alpha: 0.35),
                                      width: 2,
                                    ),
                                  ),
                                  child: ClipOval(
                                    child: (user?.avatarUrl != null && user!.avatarUrl!.isNotEmpty)
                                        ? Image.network(
                                            user.avatarUrl!,
                                            width: 96,
                                            height: 96,
                                            cacheWidth: 288,
                                            fit: BoxFit.cover,
                                            errorBuilder: (_, _, _) => Center(
                                              child: Text(
                                                user.initials,
                                                style: TextStyle(
                                                  color: context.colors.accentLight,
                                                  fontSize: 32,
                                                  fontWeight: FontWeight.w700,
                                                ),
                                              ),
                                            ),
                                          )
                                        : Center(
                                            child: Text(
                                              user?.initials ?? 'U',
                                              style: TextStyle(
                                                color: context.colors.accentLight,
                                                fontSize: 32,
                                                fontWeight: FontWeight.w700,
                                              ),
                                            ),
                                          ),
                                  ),
                                ),
                                Positioned(
                                  bottom: 0,
                                  right: 0,
                                  child: Container(
                                    width: 30,
                                    height: 30,
                                    decoration: BoxDecoration(
                                      shape: BoxShape.circle,
                                      color: context.colors.accent,
                                      border: Border.all(color: Colors.black, width: 2),
                                    ),
                                    child: const Icon(
                                      CupertinoIcons.camera_fill,
                                      color: Colors.black,
                                      size: 15,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          ).entrance(context, slide: 0),

                          SizedBox(height: 16),

                          Text(
                            user?.fullName ?? 'User',
                            style: TextStyle(
                              fontSize: 24,
                              fontWeight: FontWeight.w800,
                              color: Colors.white,
                              letterSpacing: -0.4,
                            ),
                          ).entrance(
                            context,
                            delay: const Duration(milliseconds: 100),
                            slide: 0,
                          ),

                          SizedBox(height: 4),

                          Text(
                            user?.email ?? '',
                            style: TextStyle(
                              fontSize: 14,
                              color: Colors.white.withValues(alpha: 0.55),
                            ),
                          ).entrance(
                            context,
                            delay: const Duration(milliseconds: 150),
                            slide: 0,
                          ),

                          SizedBox(height: 2),

                          Text(
                            user?.phone ?? '',
                            style: TextStyle(
                              fontSize: 14,
                              color: Colors.white.withValues(alpha: 0.55),
                            ),
                          ).entrance(
                            context,
                            delay: const Duration(milliseconds: 200),
                            slide: 0,
                          ),

                          SizedBox(height: 24),

                          SurfaceCard(
                            radius: 24,
                            padding: EdgeInsets.symmetric(vertical: 18),
                            child: Row(
                              children: [
                                _StatTile(
                                  value: '${bookingProv.bookings.length}',
                                  label: 'Bookings',
                                ),
                                Container(
                                  width: 1,
                                  height: 32,
                                  color: Colors.white.withValues(alpha: 0.08),
                                ),
                                _StatTile(
                                  value:
                                      '${bookingProv.completedBookings.length}',
                                  label: 'Completed',
                                ),
                                Container(
                                  width: 1,
                                  height: 32,
                                  color: Colors.white.withValues(alpha: 0.08),
                                ),
                                _StatTile(
                                  value: '${bookingProv.activeBookings.length}',
                                  label: 'Active',
                                ),
                              ],
                            ),
                          ).entrance(
                            context,
                            delay: const Duration(milliseconds: 300),
                            slide: 0,
                          ),
                        ],
                      ),
                    ),
                  ),

                  // ── Menu ─────────────────────────────────────────────────
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: EdgeInsets.symmetric(horizontal: 24),
                      child: Column(
                        children: [
                          if (auth.isLoggedIn)
                          _MenuSection(
                            title: 'Account',
                            items: [
                              _MenuItem(
                                CupertinoIcons.person_fill,
                                'Edit Profile',
                                'Update your personal info',
                                onTap: () => _showEditProfile(context, auth),
                              ),
                              _MenuItem(
                                CupertinoIcons.bell_fill,
                                'Notifications',
                                'Updates about your bookings',
                                onTap: () => context.push(
                                  AppConstants.routeNotifications,
                                ),
                              ),
                              _MenuItem(
                                CupertinoIcons.trash_fill,
                                'Delete Account',
                                'Permanently erase your account and data',
                                onTap: () =>
                                    _confirmDeleteAccount(context, auth),
                              ),
                            ],
                          ),

                          if (auth.isLoggedIn) SizedBox(height: 22),

                          if (auth.isLoggedIn)
                          _MenuSection(
                            title: 'My Activity',
                            items: [
                              _MenuItem(
                                CupertinoIcons.square_list_fill,
                                'My Bookings',
                                'View all your bookings',
                                onTap: () =>
                                    context.go(AppConstants.routeBookings),
                              ),
                              _MenuItem(
                                CupertinoIcons.creditcard_fill,
                                'Payment History',
                                'View all transactions',
                                onTap: () =>
                                    context.go(AppConstants.routePayments),
                              ),
                              _MenuItem(
                                CupertinoIcons.car_fill,
                                'Vehicle Garage & Records',
                                'View vehicle profiles & official transport documents',
                                onTap: () =>
                                    context.push(AppConstants.routeGarage),
                              ),
                            ],
                          ),

                               _MenuSection(
                            title: 'Support',
                            items: [
                              _MenuItem(
                                CupertinoIcons.headphones,
                                'Contact Support',
                                'Email and phone support',
                                onTap: () => showContactSupportSheet(context),
                              ),
                            ],
                          ),

                          SizedBox(height: 22),

                          _MenuSection(
                            title: 'Legal',
                            items: [
                              _MenuItem(
                                CupertinoIcons.doc_text_fill,
                                'Terms of Service',
                                '',
                                onTap: () => showTermsOfService(context),
                              ),
                              _MenuItem(
                                CupertinoIcons.hand_raised_fill,
                                'Privacy Policy',
                                '',
                                onTap: () => showPrivacyPolicy(context),
                              ),
                              _MenuItem(
                                CupertinoIcons.info_circle_fill,
                                'About ${AppConstants.appName}',
                                '',
                                onTap: () => showAboutFullSpeedLogistics(context),
                              ),
                            ],
                          ),

                          if (auth.isLoggedIn) SizedBox(height: 28),

                          if (auth.isLoggedIn)
                          Semantics(
                            button: true,
                            child: GestureDetector(
                              onTap: () => _confirmLogout(context, auth),
                              child: GlassPill(
                                tint: context.colors.error,
                                padding: EdgeInsets.symmetric(vertical: 16),
                                child: Row(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Icon(
                                      CupertinoIcons.arrow_right_square_fill,
                                      size: 18,
                                      color: context.colors.error,
                                    ),
                                    SizedBox(width: 8),
                                    Text(
                                      'Sign Out',
                                      style: TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w700,
                                        color: context.colors.error,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),

                          // Clear the floating nav bar.
                          SizedBox(
                            height: MediaQuery.paddingOf(context).bottom + 24,
                          ),
                        ],
                      ).entrance(
                        context,
                        delay: const Duration(milliseconds: 200),
                        slide: 0,
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }

  void _confirmLogout(BuildContext context, AuthProvider auth) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _GlassSheet(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 36,
              height: 4,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.2),
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            SizedBox(height: 24),
            Text(
              'Sign Out?',
              style: TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.w800,
                color: Colors.white,
              ),
            ),
            SizedBox(height: 8),
            Text(
              'Are you sure you want to sign out?',
              style: TextStyle(
                fontSize: 14,
                color: Colors.white.withValues(alpha: 0.6),
              ),
            ),
            SizedBox(height: 24),
            Row(
              children: [
                Expanded(
                  child: GestureDetector(
                    onTap: () => Navigator.pop(ctx),
                    child: GlassPill(
                      padding: EdgeInsets.symmetric(vertical: 15),
                      child: Center(
                        child: Text(
                          'Cancel',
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
                SizedBox(width: 12),
                Expanded(
                  child: GestureDetector(
                    onTap: () async {
                      Navigator.pop(ctx);
                      await auth.logout();
                      if (context.mounted) context.go(AppConstants.routeLogin);
                    },
                    child: Container(
                      padding: EdgeInsets.symmetric(vertical: 15),
                      decoration: BoxDecoration(
                        color: context.colors.error,
                        borderRadius: BorderRadius.circular(999),
                        boxShadow: [
                          BoxShadow(
                            color: context.colors.error.withValues(alpha: 0.35),
                            blurRadius: 16,
                          ),
                        ],
                      ),
                      child: Center(
                        child: Text(
                          'Sign Out',
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: Colors.white,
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
    );
  }

  void _confirmDeleteAccount(BuildContext context, AuthProvider auth) {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      isDismissible: false,
      enableDrag: false,
      isScrollControlled: true,
      builder: (ctx) {
        var isDeleting = false;

        return StatefulBuilder(
          builder: (ctx, setSheetState) => PopScope(
            canPop: !isDeleting,
            child: _GlassSheet(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 36,
                    height: 4,
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.2),
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                  SizedBox(height: 24),
                  Icon(
                    CupertinoIcons.exclamationmark_triangle_fill,
                    size: 34,
                    color: context.colors.error,
                  ),
                  SizedBox(height: 14),
                  Text(
                    'Delete Account?',
                    style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                      color: Colors.white,
                    ),
                  ),
                  SizedBox(height: 10),
                  Text(
                    'This permanently deletes your account and personal data '
                    '\u2014 your profile, saved contact details, notifications '
                    'and vehicle records. Any booking still in progress will be '
                    'cancelled.\n\nThis cannot be undone, and you will be '
                    'signed out of this device.',
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 14,
                      height: 1.45,
                      color: Colors.white.withValues(alpha: 0.65),
                    ),
                  ),
                  SizedBox(height: 24),
                  Row(
                    children: [
                      Expanded(
                        child: GestureDetector(
                          onTap: isDeleting ? null : () => Navigator.pop(ctx),
                          child: Opacity(
                            opacity: isDeleting ? 0.4 : 1,
                            child: GlassPill(
                              padding: EdgeInsets.symmetric(vertical: 15),
                              child: Center(
                                child: Text(
                                  'Cancel',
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
                      ),
                      SizedBox(width: 12),
                      Expanded(
                        child: GestureDetector(
                          onTap: isDeleting
                              ? null
                              : () async {
                                  setSheetState(() => isDeleting = true);
                                  final navigator = Navigator.of(ctx);
                                  final ok = await auth.deleteAccount();

                                  if (!context.mounted) return;
                                  navigator.pop();

                                  if (ok) {
                                    context.go(AppConstants.routeLogin);
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(
                                        content: Text(
                                          'Your account has been permanently deleted.',
                                        ),
                                      ),
                                    );
                                  } else {
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(
                                        backgroundColor: context.colors.error,
                                        content: Text(
                                          auth.errorMessage ??
                                              'Could not delete your account. Please try again.',
                                        ),
                                      ),
                                    );
                                  }
                                },
                          child: Container(
                            padding: EdgeInsets.symmetric(vertical: 15),
                            decoration: BoxDecoration(
                              color: context.colors.error,
                              borderRadius: BorderRadius.circular(999),
                              boxShadow: [
                                BoxShadow(
                                  color: context.colors.error
                                      .withValues(alpha: 0.35),
                                  blurRadius: 16,
                                ),
                              ],
                            ),
                            child: Center(
                              child: isDeleting
                                  ? SizedBox(
                                      width: 18,
                                      height: 18,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2,
                                        color: Colors.white,
                                      ),
                                    )
                                  : Text(
                                      'Delete Account',
                                      style: TextStyle(
                                        fontSize: 15,
                                        fontWeight: FontWeight.w700,
                                        color: Colors.white,
                                      ),
                                    ),
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                  SizedBox(height: MediaQuery.paddingOf(context).bottom),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  void _showEditProfile(BuildContext context, AuthProvider auth) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _EditProfileSheet(auth: auth),
    );
  }
}

class _EditProfileSheet extends StatefulWidget {
  final AuthProvider auth;

  const _EditProfileSheet({required this.auth});

  @override
  State<_EditProfileSheet> createState() => _EditProfileSheetState();
}

class _EditProfileSheetState extends State<_EditProfileSheet> {
  late final TextEditingController _firstCtrl;
  late final TextEditingController _lastCtrl;
  late final TextEditingController _phoneCtrl;
  final ImagePicker _picker = ImagePicker();

  String? _avatarUrl;
  Uint8List? _previewBytes;
  bool _isUploading = false;
  bool _isSaving = false;

  @override
  void initState() {
    super.initState();
    final user = widget.auth.user;
    _firstCtrl = TextEditingController(text: user?.firstName ?? '');
    _lastCtrl = TextEditingController(text: user?.lastName ?? '');
    _phoneCtrl = TextEditingController(text: user?.phone ?? '');
    _avatarUrl = user?.avatarUrl;
  }

  @override
  void dispose() {
    _firstCtrl.dispose();
    _lastCtrl.dispose();
    _phoneCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickAndUploadImage(ImageSource source) async {
    try {
      final picked = await _picker.pickImage(
        source: source,
        maxWidth: 800,
        maxHeight: 800,
        imageQuality: 85,
      );
      if (picked == null) return;

      final bytes = await picked.readAsBytes();
      setState(() {
        _previewBytes = bytes;
        _isUploading = true;
      });

      final res = await ApiClient.instance.uploadFile(
        bytes: bytes,
        fileName: picked.name.isNotEmpty ? picked.name : 'avatar.jpg',
        folder: 'avatars',
      );

      if (mounted) {
        if (res.isSuccess && res.data is Map && res.data['url'] != null) {
          setState(() {
            _avatarUrl = res.data['url'] as String;
            _isUploading = false;
          });
        } else {
          setState(() {
            _isUploading = false;
          });
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(res.errorMessage ?? 'Failed to upload photo.'),
              backgroundColor: context.colors.error,
            ),
          );
        }
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          _isUploading = false;
        });
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Failed to pick photo: $e'),
            backgroundColor: context.colors.error,
          ),
        );
      }
    }
  }

  void _showImageSourcePicker() {
    showModalBottomSheet(
      context: context,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _GlassSheet(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 36,
              height: 4,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.2),
                borderRadius: BorderRadius.circular(2),
              ),
            ),
            const SizedBox(height: 18),
            const Text(
              'Change Profile Photo',
              style: TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w800,
                color: Colors.white,
              ),
            ),
            const SizedBox(height: 18),
            ListTile(
              leading: Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: context.colors.accent.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  CupertinoIcons.camera_fill,
                  color: context.colors.accentLight,
                  size: 20,
                ),
              ),
              title: const Text(
                'Take Photo',
                style: TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w600,
                ),
              ),
              subtitle: Text(
                'Use camera to capture photo',
                style: TextStyle(
                  color: Colors.white.withValues(alpha: 0.5),
                  fontSize: 12,
                ),
              ),
              onTap: () {
                Navigator.pop(ctx);
                _pickAndUploadImage(ImageSource.camera);
              },
            ),
            ListTile(
              leading: Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: context.colors.accent.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(
                  CupertinoIcons.photo_fill,
                  color: context.colors.accentLight,
                  size: 20,
                ),
              ),
              title: const Text(
                'Choose from Gallery',
                style: TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w600,
                ),
              ),
              subtitle: Text(
                'Select a photo from your library',
                style: TextStyle(
                  color: Colors.white.withValues(alpha: 0.5),
                  fontSize: 12,
                ),
              ),
              onTap: () {
                Navigator.pop(ctx);
                _pickAndUploadImage(ImageSource.gallery);
              },
            ),
            const SizedBox(height: 12),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final initials = widget.auth.user?.initials ?? 'U';

    return Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.of(context).viewInsets.bottom,
      ),
      child: _GlassSheet(
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Center(
                child: Container(
                  width: 36,
                  height: 4,
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.2),
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ),
              const SizedBox(height: 18),
              const Text(
                'Edit Profile',
                style: TextStyle(
                  fontSize: 20,
                  fontWeight: FontWeight.w800,
                  color: Colors.white,
                ),
              ),
              const SizedBox(height: 20),

              // ── Profile Photo Picker ──────────────────────────
              Center(
                child: Column(
                  children: [
                    GestureDetector(
                      onTap: _isUploading ? null : _showImageSourcePicker,
                      child: Stack(
                        alignment: Alignment.center,
                        children: [
                          Container(
                            width: 88,
                            height: 88,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: context.colors.accent.withValues(alpha: 0.12),
                              border: Border.all(
                                color: context.colors.accent.withValues(alpha: 0.35),
                                width: 2,
                              ),
                            ),
                            child: ClipOval(
                              child: _previewBytes != null
                                  ? Image.memory(
                                      _previewBytes!,
                                      width: 88,
                                      height: 88,
                                      fit: BoxFit.cover,
                                    )
                                  : (_avatarUrl != null && _avatarUrl!.isNotEmpty)
                                      ? Image.network(
                                          _avatarUrl!,
                                          width: 88,
                                          height: 88,
                                          cacheWidth: 264,
                                          fit: BoxFit.cover,
                                          errorBuilder: (_, _, _) => Center(
                                            child: Text(
                                              initials,
                                              style: TextStyle(
                                                color: context.colors.accentLight,
                                                fontSize: 28,
                                                fontWeight: FontWeight.w700,
                                              ),
                                            ),
                                          ),
                                        )
                                      : Center(
                                          child: Text(
                                            initials,
                                            style: TextStyle(
                                              color: context.colors.accentLight,
                                              fontSize: 28,
                                              fontWeight: FontWeight.w700,
                                            ),
                                          ),
                                        ),
                            ),
                          ),
                          if (_isUploading)
                            Container(
                              width: 88,
                              height: 88,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: Colors.black.withValues(alpha: 0.65),
                              ),
                              child: const Center(
                                child: CupertinoActivityIndicator(
                                  color: Colors.white,
                                  radius: 12,
                                ),
                              ),
                            ),
                          Positioned(
                            bottom: 0,
                            right: 0,
                            child: Container(
                              width: 28,
                              height: 28,
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: context.colors.accent,
                                border: Border.all(color: Colors.black, width: 2),
                              ),
                              child: const Icon(
                                CupertinoIcons.camera_fill,
                                color: Colors.black,
                                size: 13,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      _isUploading ? 'Uploading photo...' : 'Tap to change photo',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w500,
                        color: _isUploading
                            ? context.colors.accentLight
                            : Colors.white.withValues(alpha: 0.55),
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 20),
              Row(
                children: [
                  Expanded(
                    child: TextFormField(
                      controller: _firstCtrl,
                      decoration: const InputDecoration(labelText: 'First Name'),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: TextFormField(
                      controller: _lastCtrl,
                      decoration: const InputDecoration(labelText: 'Last Name'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _phoneCtrl,
                decoration: const InputDecoration(labelText: 'Phone'),
                keyboardType: TextInputType.phone,
              ),
              const SizedBox(height: 24),
              CustomButton(
                label: 'Save Changes',
                isLoading: _isSaving,
                borderRadius: 30,
                onPressed: _isUploading || _isSaving
                    ? null
                    : () async {
                        setState(() => _isSaving = true);
                        try {
                          await widget.auth.updateProfile(
                            firstName: _firstCtrl.text.trim(),
                            lastName: _lastCtrl.text.trim(),
                            phone: _phoneCtrl.text.trim(),
                            avatarUrl: _avatarUrl,
                          );
                          if (context.mounted) {
                            Navigator.pop(context);
                          }
                        } finally {
                          if (mounted) {
                            setState(() => _isSaving = false);
                          }
                        }
                      },
              ),
              const SizedBox(height: 12),
            ],
          ),
        ),
      ),
    );
  }
}

class _StatTile extends StatelessWidget {
  final String value;
  final String label;

  const _StatTile({required this.value, required this.label});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        children: [
          Text(
            value,
            style: TextStyle(
              fontSize: 24,
              fontWeight: FontWeight.w800,
              color: Colors.white,
            ),
          ),
          SizedBox(height: 2),
          Text(
            label,
            style: TextStyle(
              fontSize: 12,
              color: Colors.white.withValues(alpha: 0.5),
            ),
          ),
        ],
      ),
    );
  }
}

/// Dark frosted bottom sheet floating just above the screen edge.
class _GlassSheet extends StatelessWidget {
  final Widget child;
  const _GlassSheet({required this.child});

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      minimum: EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 12),
        child: GlassContainer(
          radius: 32,
          blur: true,
          child: Container(
            padding: EdgeInsets.fromLTRB(24, 14, 24, 24),
            decoration: BoxDecoration(
              color: Color(0xE6101010),
              borderRadius: BorderRadius.circular(32),
            ),
            child: child,
          ),
        ),
      ),
    );
  }
}

class _MenuSection extends StatelessWidget {
  final String title;
  final List<_MenuItem> items;

  const _MenuSection({required this.title, required this.items});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: EdgeInsets.only(left: 6, bottom: 10),
          child: Text(
            title.toUpperCase(),
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w700,
              color: Colors.white.withValues(alpha: 0.45),
              letterSpacing: 1.2,
            ),
          ),
        ),
        SurfaceCard(
          radius: 24,
          child: Column(
            children: [
              for (var i = 0; i < items.length; i++) ...[
                ListTile(
                  leading: IconTile(
                    icon: items[i].icon,
                    size: 36,
                    iconSize: 18,
                    radius: 12,
                  ),
                  title: Text(
                    items[i].title,
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: Colors.white,
                    ),
                  ),
                  subtitle: items[i].subtitle.isEmpty
                      ? null
                      : Text(
                          items[i].subtitle,
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.white.withValues(alpha: 0.5),
                          ),
                        ),
                  trailing: Icon(
                    CupertinoIcons.chevron_right,
                    color: Colors.white.withValues(alpha: 0.35),
                    size: 20,
                  ),
                  onTap: items[i].onTap,
                  contentPadding: EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 4,
                  ),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(24),
                  ),
                ),
                if (i < items.length - 1)
                  Padding(
                    padding: EdgeInsets.only(left: 68, right: 16),
                    child: Container(
                      height: 1,
                      color: Colors.white.withValues(alpha: 0.06),
                    ),
                  ),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

class _MenuItem {
  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  _MenuItem(this.icon, this.title, this.subtitle, {required this.onTap});
}
