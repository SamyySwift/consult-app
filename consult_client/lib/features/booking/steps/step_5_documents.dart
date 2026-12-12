import 'package:flutter/material.dart';
import 'package:flutter/cupertino.dart' show CupertinoIcons, CupertinoActivityIndicator;
import 'package:provider/provider.dart';
import 'package:dotted_border/dotted_border.dart';
import 'package:image_picker/image_picker.dart';
import 'package:file_picker/file_picker.dart';
import 'dart:io';
import '../providers/booking_provider.dart';
import '../models/booking_model.dart' show maxVehiclePhotos;
import '../../../../core/network/api_client.dart';
import '../../../../core/theme/app_colors.dart';
import '../../../../core/widgets/custom_button.dart';

class Step5Documents extends StatefulWidget {
  final VoidCallback onNext;
  const Step5Documents({super.key, required this.onNext});

  @override
  State<Step5Documents> createState() => _Step5DocumentsState();
}

class _Step5DocumentsState extends State<Step5Documents> {
  final _picker = ImagePicker();
  bool _isUploading = false;
  String _uploadStatus = '';
  bool _isUploadingPhotos = false;
  String _photoUploadStatus = '';

  void _showMessage(String message, {bool isError = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(message),
        backgroundColor: isError ? context.colors.error : null,
      ),
    );
  }

  // ── Vehicle photos ────────────────────────────────────────────────────────
  // Optional: a booking can carry none, and never more than [maxVehiclePhotos].

  Future<void> _uploadVehiclePhotos(List<XFile> files) async {
    if (files.isEmpty) return;
    final prov = context.read<BookingProvider>();

    setState(() {
      _isUploadingPhotos = true;
      _photoUploadStatus = files.length == 1
          ? 'Uploading photo…'
          : 'Uploading ${files.length} photos…';
    });

    var skipped = 0;
    try {
      for (final file in files) {
        // The cap is re-checked per photo: the picker's limit is advisory on
        // some platforms, and photos may have been added mid-upload.
        if (prov.vehiclePhotoSlotsLeft <= 0) {
          skipped++;
          continue;
        }
        final bytes = await file.readAsBytes();
        final res = await ApiClient.instance.uploadFile(
          bytes: bytes,
          fileName: file.name.isNotEmpty
              ? file.name
              : 'vehicle_${DateTime.now().millisecondsSinceEpoch}.jpg',
          folder: 'vehicle-photos',
        );
        if (!mounted) return;
        if (res.isSuccess && res.data is Map && res.data['url'] != null) {
          prov.addVehiclePhoto(res.data['url'] as String);
        } else {
          _showMessage(res.errorMessage ?? 'Failed to upload photo', isError: true);
        }
      }
      if (skipped > 0) {
        _showMessage('Only $maxVehiclePhotos vehicle photos can be attached.');
      }
    } catch (e) {
      _showMessage('Upload error: $e', isError: true);
    } finally {
      if (mounted) {
        setState(() {
          _isUploadingPhotos = false;
          _photoUploadStatus = '';
        });
      }
    }
  }

  Future<void> _pickVehiclePhotos(ImageSource source) async {
    final slotsLeft = context.read<BookingProvider>().vehiclePhotoSlotsLeft;
    if (slotsLeft <= 0) {
      _showMessage('You can attach up to $maxVehiclePhotos vehicle photos.');
      return;
    }

    try {
      if (source == ImageSource.camera) {
        final shot = await _picker.pickImage(
          source: ImageSource.camera,
          imageQuality: 80,
          maxWidth: 1600,
        );
        if (shot == null) return;
        await _uploadVehiclePhotos([shot]);
        return;
      }

      final picked = await _picker.pickMultiImage(
        imageQuality: 80,
        maxWidth: 1600,
        limit: slotsLeft,
      );
      if (picked.isEmpty) return;
      if (picked.length > slotsLeft) {
        _showMessage(
          'Only the first $slotsLeft photo${slotsLeft != 1 ? 's' : ''} '
          'will be added — the limit is $maxVehiclePhotos.',
        );
      }
      await _uploadVehiclePhotos(picked.take(slotsLeft).toList());
    } catch (_) {
      _showMessage('Could not access camera/gallery');
    }
  }

  void _showPhotoPickerOptions() {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(color: context.colors.border, borderRadius: BorderRadius.circular(2)),
              ),
              const SizedBox(height: 20),
              const Text('Add Vehicle Photo', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
              const SizedBox(height: 20),
              ListTile(
                leading: Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: context.colors.info.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(CupertinoIcons.camera_fill, color: context.colors.info, size: 20),
                ),
                title: const Text('Take Photo'),
                subtitle: const Text('Shoot the vehicle now'),
                onTap: () {
                  Navigator.pop(ctx);
                  _pickVehiclePhotos(ImageSource.camera);
                },
              ),
              ListTile(
                leading: Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: Colors.purple.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Icon(CupertinoIcons.photo_fill_on_rectangle_fill, color: Colors.purpleAccent, size: 20),
                ),
                title: const Text('Choose from Gallery'),
                subtitle: const Text('Pick photos from your library'),
                onTap: () {
                  Navigator.pop(ctx);
                  _pickVehiclePhotos(ImageSource.gallery);
                },
              ),
              const SizedBox(height: 8),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _uploadAndAddFile({
    required List<int> bytes,
    required String fileName,
  }) async {
    setState(() {
      _isUploading = true;
      _uploadStatus = 'Uploading $fileName…';
    });

    try {
      final res = await ApiClient.instance.uploadFile(
        bytes: bytes,
        fileName: fileName,
        folder: 'documents',
      );
      if (!mounted) return;
      if (res.isSuccess && res.data is Map && res.data['url'] != null) {
        final url = res.data['url'] as String;
        context.read<BookingProvider>().addDocument(url);
      } else {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(res.errorMessage ?? 'Failed to upload document'),
            backgroundColor: context.colors.error,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Upload error: $e'),
            backgroundColor: context.colors.error,
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _isUploading = false;
          _uploadStatus = '';
        });
      }
    }
  }

  Future<void> _pickImage(ImageSource source) async {
    try {
      final file = await _picker.pickImage(source: source, imageQuality: 85);
      if (file == null) return;
      final bytes = await file.readAsBytes();
      await _uploadAndAddFile(
        bytes: bytes,
        fileName: file.name.isNotEmpty ? file.name : 'document_${DateTime.now().millisecondsSinceEpoch}.jpg',
      );
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not access camera/gallery')),
        );
      }
    }
  }

  Future<void> _pickDocuments() async {
    try {
      final result = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'txt', 'png', 'jpg', 'jpeg'],
        allowMultiple: true,
        withData: true,
      );

      if (result == null || result.files.isEmpty) return;

      setState(() {
        _isUploading = true;
        _uploadStatus = 'Uploading ${result.files.length} document(s)…';
      });

      for (final file in result.files) {
        List<int>? bytes = file.bytes;
        if (bytes == null && file.path != null) {
          bytes = await File(file.path!).readAsBytes();
        }
        if (bytes != null) {
          final res = await ApiClient.instance.uploadFile(
            bytes: bytes,
            fileName: file.name,
            folder: 'documents',
          );
          if (mounted && res.isSuccess && res.data is Map && res.data['url'] != null) {
            context.read<BookingProvider>().addDocument(res.data['url'] as String);
          }
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Could not select document: $e')),
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _isUploading = false;
          _uploadStatus = '';
        });
      }
    }
  }

  void _showPickerOptions() {
    showModalBottomSheet(
      context: context,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(color: context.colors.border, borderRadius: BorderRadius.circular(2)),
              ),
              const SizedBox(height: 20),
              const Text('Add Document', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
              const SizedBox(height: 20),
              ListTile(
                leading: Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: context.colors.accent.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(CupertinoIcons.doc_text_fill, color: context.colors.accent, size: 20),
                ),
                title: const Text('Upload Document (PDF, Word, etc.)'),
                subtitle: const Text('Choose PDF, DOCX, DOC from files'),
                onTap: () {
                  Navigator.pop(ctx);
                  _pickDocuments();
                },
              ),
              ListTile(
                leading: Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: context.colors.info.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(CupertinoIcons.camera_fill, color: context.colors.info, size: 20),
                ),
                title: const Text('Take Photo'),
                subtitle: const Text('Use camera to capture document'),
                onTap: () {
                  Navigator.pop(ctx);
                  _pickImage(ImageSource.camera);
                },
              ),
              ListTile(
                leading: Container(
                  width: 40,
                  height: 40,
                  decoration: BoxDecoration(
                    color: Colors.purple.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Icon(CupertinoIcons.photo_fill_on_rectangle_fill, color: Colors.purpleAccent, size: 20),
                ),
                title: const Text('Choose from Gallery'),
                subtitle: const Text('Select photo from library'),
                onTap: () {
                  Navigator.pop(ctx);
                  _pickImage(ImageSource.gallery);
                },
              ),
              const SizedBox(height: 8),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Consumer<BookingProvider>(
      builder: (context, prov, _) {
        final docs = prov.draft.documentPaths;
        final photos = prov.draft.vehiclePhotos;
        final canAddPhotos = photos.length < maxVehiclePhotos;
        // Uploads are serialized, so either upload blocks both pickers
        final isBusy = _isUploading || _isUploadingPhotos;

        return SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const _SectionHeader(
                icon: CupertinoIcons.cloud_upload_fill,
                title: 'Photos & Documents',
                subtitle: 'Add vehicle photos and proof of ownership',
              ),

              const SizedBox(height: 24),

              // ── Vehicle photos: optional, up to maxVehiclePhotos ──────────
              Row(
                children: [
                  Text(
                    'Vehicle Photos',
                    style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: context.colors.textPrimary),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                    decoration: BoxDecoration(
                      color: context.colors.surfaceVariant,
                      borderRadius: BorderRadius.circular(6),
                    ),
                    child: Text(
                      'Optional',
                      style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: context.colors.textSecondary),
                    ),
                  ),
                  const Spacer(),
                  Text(
                    '${photos.length} of $maxVehiclePhotos',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: canAddPhotos ? context.colors.textSecondary : context.colors.accent,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                'Front, rear and both sides help us check your vehicle in. '
                'Add up to $maxVehiclePhotos, or none at all.',
                style: TextStyle(fontSize: 12, color: context.colors.textLight, height: 1.4),
              ),
              const SizedBox(height: 12),

              GridView.builder(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 3,
                  crossAxisSpacing: 10,
                  mainAxisSpacing: 10,
                  childAspectRatio: 1,
                ),
                itemCount: photos.length + (canAddPhotos ? 1 : 0),
                itemBuilder: (context, i) {
                  if (i >= photos.length) {
                    return _AddPhotoTile(
                      isBusy: _isUploadingPhotos,
                      onTap: isBusy ? null : _showPhotoPickerOptions,
                    );
                  }
                  return _VehiclePhotoTile(
                    url: photos[i],
                    index: i,
                    onRemove: () => prov.removeVehiclePhoto(i),
                  );
                },
              ),

              if (_isUploadingPhotos) ...[
                const SizedBox(height: 12),
                _UploadingBanner(
                  message: _photoUploadStatus.isNotEmpty ? _photoUploadStatus : 'Uploading photo…',
                ),
              ],

              if (!canAddPhotos) ...[
                const SizedBox(height: 10),
                Row(
                  children: [
                    Icon(CupertinoIcons.checkmark_circle_fill, color: context.colors.accent, size: 14),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        'Photo limit reached. Remove one to swap it out.',
                        style: TextStyle(fontSize: 12, color: context.colors.textSecondary),
                      ),
                    ),
                  ],
                ),
              ],

              const SizedBox(height: 24),
              Divider(color: context.colors.divider, height: 1),
              const SizedBox(height: 24),

              // Required documents info
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: context.colors.infoLight,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Icon(CupertinoIcons.info_circle_fill, color: context.colors.info, size: 16),
                        const SizedBox(width: 8),
                        Text(
                          'Required Documents',
                          style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: context.colors.info),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    ...['Proof of ownership / title', 'Valid ID of the vehicle owner'].map(
                      (doc) => Padding(
                        padding: const EdgeInsets.only(bottom: 4),
                        child: Row(
                          children: [
                            Icon(CupertinoIcons.checkmark_circle_fill, color: context.colors.info, size: 14),
                            const SizedBox(width: 8),
                            Text(doc, style: TextStyle(fontSize: 12, color: context.colors.info)),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),

              const SizedBox(height: 24),

              Text('Uploaded Documents', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: context.colors.textPrimary)),
              const SizedBox(height: 12),

              // Document grid
              if (docs.isNotEmpty) ...[
                GridView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: 3,
                    crossAxisSpacing: 10,
                    mainAxisSpacing: 10,
                    childAspectRatio: 1,
                  ),
                  itemCount: docs.length,
                  itemBuilder: (context, i) => _DocumentTile(
                    path: docs[i],
                    onRemove: () => prov.removeDocument(i),
                  ),
                ),
                const SizedBox(height: 12),
              ],

              // Upload status indicator
              if (_isUploading) ...[
                _UploadingBanner(
                  message: _uploadStatus.isNotEmpty ? _uploadStatus : 'Uploading document…',
                ),
                const SizedBox(height: 12),
              ],

              // Upload button
              GestureDetector(
                onTap: isBusy ? null : _showPickerOptions,
                child: DottedBorder(
                  borderType: BorderType.RRect,
                  radius: const Radius.circular(16),
                  color: context.colors.accent,
                  strokeWidth: 1.5,
                  dashPattern: const [8, 4],
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(vertical: 28),
                    decoration: BoxDecoration(
                      color: context.colors.accent.withValues(alpha: 0.04),
                      borderRadius: BorderRadius.circular(16),
                    ),
                    child: Column(
                      children: [
                        Container(
                          width: 48,
                          height: 48,
                          decoration: BoxDecoration(
                            color: context.colors.accent.withValues(alpha: 0.12),
                            shape: BoxShape.circle,
                          ),
                          child: Icon(CupertinoIcons.plus, color: context.colors.accent, size: 28),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          'Tap to upload document',
                          style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: context.colors.accent),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'PDF, DOC, JPG, PNG up to 15MB',
                          style: TextStyle(fontSize: 12, color: context.colors.textLight),
                        ),
                      ],
                    ),
                  ),
                ),
              ),

              const SizedBox(height: 16),

              Text(
                '${photos.length} photo${photos.length != 1 ? 's' : ''} · '
                '${docs.length} document${docs.length != 1 ? 's' : ''} uploaded',
                style: TextStyle(fontSize: 12, color: context.colors.textSecondary),
              ),

              const SizedBox(height: 32),

              CustomButton(
                label: isBusy
                    ? 'Uploading…'
                    : (docs.isEmpty && photos.isEmpty ? 'Skip for Now' : 'Continue'),
                onPressed: isBusy ? null : widget.onNext,
              ),

              const SizedBox(height: 24),
            ],
          ),
        );
      },
    );
  }
}

/// A banner shown while files are being uploaded.
class _UploadingBanner extends StatelessWidget {
  final String message;

  const _UploadingBanner({required this.message});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: context.colors.accent.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: context.colors.accent.withValues(alpha: 0.3)),
      ),
      child: Row(
        children: [
          const CupertinoActivityIndicator(),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              message,
              style: TextStyle(fontSize: 13, color: context.colors.accent, fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }
}

/// One uploaded vehicle photo, numbered, with a remove button.
class _VehiclePhotoTile extends StatelessWidget {
  final String url;
  final int index;
  final VoidCallback onRemove;

  const _VehiclePhotoTile({required this.url, required this.index, required this.onRemove});

  @override
  Widget build(BuildContext context) {
    return Stack(
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: Container(
            width: double.infinity,
            height: double.infinity,
            color: context.colors.surfaceVariant,
            child: Image.network(
              url,
              // The tile is about a third of the screen; decode near that size
              cacheWidth: 400,
              width: double.infinity,
              height: double.infinity,
              fit: BoxFit.cover,
              loadingBuilder: (ctx, child, progress) {
                if (progress == null) return child;
                return const Center(child: CupertinoActivityIndicator());
              },
              errorBuilder: (_, _, _) => Center(
                child: Icon(CupertinoIcons.photo_fill, color: context.colors.textLight, size: 28),
              ),
            ),
          ),
        ),
        Positioned(
          left: 4,
          bottom: 4,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
            decoration: BoxDecoration(
              color: Colors.black.withValues(alpha: 0.55),
              borderRadius: BorderRadius.circular(6),
            ),
            child: Text(
              '${index + 1}',
              style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: Colors.white),
            ),
          ),
        ),
        Positioned(
          top: 4,
          right: 4,
          child: GestureDetector(
            onTap: onRemove,
            child: Container(
              width: 22,
              height: 22,
              decoration: BoxDecoration(color: context.colors.error, shape: BoxShape.circle),
              child: const Icon(CupertinoIcons.xmark, color: Colors.white, size: 14),
            ),
          ),
        ),
      ],
    );
  }
}

/// The empty slot that opens the camera or gallery for another vehicle photo.
class _AddPhotoTile extends StatelessWidget {
  final bool isBusy;
  final VoidCallback? onTap;

  const _AddPhotoTile({required this.isBusy, this.onTap});

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: DottedBorder(
        borderType: BorderType.RRect,
        radius: const Radius.circular(12),
        color: context.colors.accent.withValues(alpha: onTap == null ? 0.4 : 1),
        strokeWidth: 1.5,
        dashPattern: const [6, 4],
        child: Container(
          width: double.infinity,
          height: double.infinity,
          decoration: BoxDecoration(
            color: context.colors.accent.withValues(alpha: 0.04),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (isBusy)
                const CupertinoActivityIndicator()
              else
                Icon(CupertinoIcons.camera_fill, color: context.colors.accent, size: 22),
              const SizedBox(height: 6),
              Text(
                isBusy ? 'Uploading' : 'Add photo',
                style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: context.colors.accent),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DocumentTile extends StatelessWidget {
  final String path;
  final VoidCallback onRemove;

  const _DocumentTile({required this.path, required this.onRemove});

  bool get _isImage {
    final clean = path.split('?').first.toLowerCase();
    return clean.endsWith('.jpg') ||
        clean.endsWith('.jpeg') ||
        clean.endsWith('.png') ||
        clean.endsWith('.webp') ||
        clean.endsWith('.gif') ||
        clean.endsWith('.heic');
  }

  String get _fileExtension {
    final clean = path.split('?').first;
    final dotIdx = clean.lastIndexOf('.');
    if (dotIdx != -1 && dotIdx < clean.length - 1) {
      return clean.substring(dotIdx + 1).toUpperCase();
    }
    return 'FILE';
  }

  String get _fileName {
    try {
      final clean = path.split('?').first;
      final segment = Uri.decodeComponent(clean.split('/').last);
      return segment.replaceFirst(RegExp(r'^\d+[-_]'), '');
    } catch (_) {
      return 'document';
    }
  }

  @override
  Widget build(BuildContext context) {
    final isRemote = path.startsWith('http://') || path.startsWith('https://');

    return Stack(
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(12),
          child: Container(
            width: double.infinity,
            height: double.infinity,
            color: context.colors.surfaceVariant,
            child: _isImage
                ? (isRemote
                    ? Image.network(
                        path,
                        width: double.infinity,
                        height: double.infinity,
                        // A thumbnail in a grid; full-resolution uploads here
                        // are what push the app past its memory limit.
                        cacheWidth: 600,
                        fit: BoxFit.cover,
                        loadingBuilder: (ctx, child, progress) {
                          if (progress == null) return child;
                          return const Center(child: CupertinoActivityIndicator());
                        },
                        errorBuilder: (_, _, _) => Container(
                          color: context.colors.surfaceVariant,
                          child: Icon(CupertinoIcons.photo_fill, color: context.colors.textLight, size: 28),
                        ),
                      )
                    : Image.file(
                        File(path),
                        cacheWidth: 600,
                        width: double.infinity,
                        height: double.infinity,
                        fit: BoxFit.cover,
                        errorBuilder: (_, _, _) => Container(
                          color: context.colors.surfaceVariant,
                          child: Icon(CupertinoIcons.doc_fill, color: context.colors.textLight, size: 36),
                        ),
                      ))
                : Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: context.colors.surfaceVariant,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: context.colors.border),
                    ),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                          decoration: BoxDecoration(
                            color: context.colors.accent.withValues(alpha: 0.15),
                            borderRadius: BorderRadius.circular(4),
                          ),
                          child: Text(
                            _fileExtension,
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w800,
                              color: context.colors.accent,
                            ),
                          ),
                        ),
                        const SizedBox(height: 4),
                        Icon(CupertinoIcons.doc_text_fill, color: context.colors.accent, size: 28),
                        const SizedBox(height: 4),
                        Text(
                          _fileName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w600,
                            color: context.colors.textPrimary,
                          ),
                        ),
                      ],
                    ),
                  ),
          ),
        ),
        Positioned(
          top: 4,
          right: 4,
          child: GestureDetector(
            onTap: onRemove,
            child: Container(
              width: 22,
              height: 22,
              decoration: BoxDecoration(color: context.colors.error, shape: BoxShape.circle),
              child: const Icon(CupertinoIcons.xmark, color: Colors.white, size: 14),
            ),
          ),
        ),
      ],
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
          width: 44, height: 44,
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
