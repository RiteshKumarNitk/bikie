import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/widgets/app_network_image.dart';
import '../../../core/widgets/app_toast.dart';
import '../../bikes/domain/bike_providers.dart';
import '../data/partner_fleet_models.dart';
import '../data/partner_fleet_repository.dart';

/// Add a new bike (`bikeId == null`) or edit one of the provider's own bikes. Pops `true` after a
/// successful save so the list can refresh.
class FleetBikeFormScreen extends ConsumerStatefulWidget {
  const FleetBikeFormScreen({super.key, this.bikeId});

  final String? bikeId;

  @override
  ConsumerState<FleetBikeFormScreen> createState() => _FleetBikeFormScreenState();
}

class _FleetBikeFormScreenState extends ConsumerState<FleetBikeFormScreen> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _brand = TextEditingController();
  final _city = TextEditingController();
  final _price = TextEditingController();
  final _deposit = TextEditingController();
  final _engineCc = TextEditingController();
  final _mileage = TextEditingController();
  final _description = TextEditingController();

  String? _categoryId;
  String? _imageUrl;
  final List<String> _gallery = [];
  bool _hasAbs = false;
  bool _instantBooking = true;
  bool _helmetIncluded = true;
  bool _deliveryAvailable = false;
  int? _fuelTankLitres;

  bool _loading = false;
  bool _uploading = false;
  bool _saving = false;
  String? _error;

  bool get _isEdit => widget.bikeId != null;

  @override
  void initState() {
    super.initState();
    if (_isEdit) _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final bike = await ref.read(partnerFleetRepositoryProvider).getBike(widget.bikeId!);
      if (!mounted) return;
      setState(() {
        _name.text = bike.name;
        _brand.text = bike.brand;
        _city.text = bike.city;
        _price.text = bike.pricePerDay.toStringAsFixed(0);
        _deposit.text = bike.securityDeposit?.toStringAsFixed(0) ?? '';
        _engineCc.text = bike.engineCc?.toString() ?? '';
        _mileage.text = bike.mileageKmpl?.toString() ?? '';
        _description.text = bike.description ?? '';
        _categoryId = bike.categoryId;
        _imageUrl = bike.imageUrl;
        _gallery
          ..clear()
          ..addAll(bike.gallery);
        _hasAbs = bike.hasAbs;
        _instantBooking = bike.instantBooking;
        _helmetIncluded = bike.helmetIncluded;
        _deliveryAvailable = bike.deliveryAvailable;
        _fuelTankLitres = bike.fuelTankLitres;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    for (final c in [_name, _brand, _city, _price, _deposit, _engineCc, _mileage, _description]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _pickMainPhoto() async {
    final picked = await ImagePicker().pickImage(source: ImageSource.gallery, imageQuality: 85);
    if (picked == null) return;
    setState(() {
      _uploading = true;
      _error = null;
    });
    try {
      final url = await ref.read(partnerFleetRepositoryProvider).uploadPhoto(File(picked.path));
      if (mounted) setState(() => _imageUrl = url);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = "Couldn't upload that photo: ${e.message}");
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _pickGallery() async {
    final remaining = 8 - _gallery.length;
    if (remaining <= 0) return;
    final picked = await ImagePicker().pickMultiImage(imageQuality: 85, limit: remaining);
    if (picked.isEmpty) return;
    setState(() {
      _uploading = true;
      _error = null;
    });
    try {
      final repo = ref.read(partnerFleetRepositoryProvider);
      for (final image in picked) {
        final url = await repo.uploadPhoto(File(image.path));
        if (mounted) setState(() => _gallery.add(url));
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = "Couldn't upload photos: ${e.message}");
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    if (_imageUrl == null) {
      setState(() => _error = 'Add a main photo of the bike.');
      return;
    }
    final input = FleetBikeInput(
      name: _name.text,
      brand: _brand.text,
      categoryId: _categoryId!,
      city: _city.text,
      pricePerDay: double.parse(_price.text),
      imageUrl: _imageUrl!,
      gallery: List.of(_gallery),
      description: _description.text,
      securityDeposit: double.tryParse(_deposit.text),
      engineCc: int.tryParse(_engineCc.text),
      mileageKmpl: int.tryParse(_mileage.text),
      fuelTankLitres: _fuelTankLitres,
      hasAbs: _hasAbs,
      instantBooking: _instantBooking,
      helmetIncluded: _helmetIncluded,
      deliveryAvailable: _deliveryAvailable,
    );
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final repo = ref.read(partnerFleetRepositoryProvider);
      if (_isEdit) {
        await repo.updateBike(widget.bikeId!, input);
      } else {
        await repo.createBike(input);
      }
      if (!mounted) return;
      showAppToast(context, _isEdit ? 'Bike updated' : 'Bike listed', variant: AppToastVariant.success);
      context.pop(true);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  String? _required(String? v) => (v == null || v.trim().isEmpty) ? 'Required' : null;

  String? _optionalInt(String? v, {required int min, required int max}) {
    if (v == null || v.isEmpty) return null;
    final n = int.tryParse(v);
    if (n == null || n < min || n > max) return 'Enter a number between $min and $max';
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final categoriesAsync = ref.watch(categoriesProvider);
    final theme = Theme.of(context);
    final digitsOnly = [FilteringTextInputFormatter.digitsOnly];

    return Scaffold(
      appBar: AppBar(title: Text(_isEdit ? 'Edit bike' : 'Add a bike')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Form(
              key: _formKey,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
                children: [
                  Text('Main photo *', style: theme.textTheme.titleSmall),
                  const SizedBox(height: 8),
                  InkWell(
                    onTap: _uploading ? null : _pickMainPhoto,
                    borderRadius: BorderRadius.circular(12),
                    child: Container(
                      height: 180,
                      clipBehavior: Clip.antiAlias,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: theme.colorScheme.outlineVariant),
                      ),
                      child: _imageUrl != null
                          ? AppNetworkImage(_imageUrl, width: double.infinity, height: 180)
                          : Center(
                              child: _uploading
                                  ? const CircularProgressIndicator()
                                  : const Column(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        Icon(Icons.add_a_photo_outlined, size: 32),
                                        SizedBox(height: 6),
                                        Text('Tap to add a photo'),
                                      ],
                                    ),
                            ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final url in _gallery)
                        Stack(
                          children: [
                            ClipRRect(
                              borderRadius: BorderRadius.circular(8),
                              child: AppNetworkImage(url, width: 72, height: 72),
                            ),
                            Positioned(
                              right: 0,
                              top: 0,
                              child: InkWell(
                                onTap: () => setState(() => _gallery.remove(url)),
                                child: const CircleAvatar(radius: 10, child: Icon(Icons.close, size: 12)),
                              ),
                            ),
                          ],
                        ),
                      if (_gallery.length < 8)
                        OutlinedButton.icon(
                          onPressed: _uploading ? null : _pickGallery,
                          icon: const Icon(Icons.photo_library_outlined),
                          label: Text('More photos (${_gallery.length}/8)'),
                        ),
                    ],
                  ),
                  const SizedBox(height: 20),
                  TextFormField(
                    controller: _name,
                    decoration: const InputDecoration(
                      labelText: 'Bike name *',
                      hintText: 'e.g. Royal Enfield Classic 350',
                    ),
                    validator: _required,
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _brand,
                    decoration: const InputDecoration(labelText: 'Brand *'),
                    validator: _required,
                  ),
                  const SizedBox(height: 12),
                  categoriesAsync.when(
                    data: (cats) => cats.isEmpty
                        ? Text(
                            'No bike categories are set up yet, so bikes can\'t be added right now. Please contact BIKIE support.',
                            style: TextStyle(color: theme.colorScheme.error),
                          )
                        : DropdownButtonFormField<String>(
                            initialValue: cats.any((c) => c.id == _categoryId) ? _categoryId : null,
                            decoration: const InputDecoration(labelText: 'Category *'),
                            items: [for (final c in cats) DropdownMenuItem(value: c.id, child: Text(c.name))],
                            onChanged: (v) => setState(() => _categoryId = v),
                            validator: (v) => v == null ? 'Pick a category' : null,
                          ),
                    loading: () => const LinearProgressIndicator(),
                    error: (_, __) => const Text("Couldn't load categories. Pull back and try again."),
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _city,
                    decoration: const InputDecoration(labelText: 'City *'),
                    validator: _required,
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: _price,
                          keyboardType: TextInputType.number,
                          inputFormatters: digitsOnly,
                          decoration: const InputDecoration(labelText: 'Price per day (₹) *'),
                          validator: (v) => (int.tryParse(v ?? '') ?? 0) <= 0 ? 'Enter a price' : null,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextFormField(
                          controller: _deposit,
                          keyboardType: TextInputType.number,
                          inputFormatters: digitsOnly,
                          decoration: const InputDecoration(labelText: 'Security deposit (₹)', hintText: '2000'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          controller: _engineCc,
                          keyboardType: TextInputType.number,
                          inputFormatters: digitsOnly,
                          decoration: const InputDecoration(labelText: 'Engine (cc)'),
                          validator: (v) => _optionalInt(v, min: 50, max: 3000),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextFormField(
                          controller: _mileage,
                          keyboardType: TextInputType.number,
                          inputFormatters: digitsOnly,
                          decoration: const InputDecoration(labelText: 'Mileage (km/l)'),
                          validator: (v) => _optionalInt(v, min: 1, max: 200),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  TextFormField(
                    controller: _description,
                    maxLines: 4,
                    maxLength: 3000,
                    decoration: const InputDecoration(
                      labelText: 'Description',
                      hintText: 'Condition, rules, what\'s included',
                    ),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Instant booking'),
                    subtitle: const Text('Off: you confirm each booking yourself'),
                    value: _instantBooking,
                    onChanged: (v) => setState(() => _instantBooking = v),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Helmet included'),
                    value: _helmetIncluded,
                    onChanged: (v) => setState(() => _helmetIncluded = v),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('ABS'),
                    value: _hasAbs,
                    onChanged: (v) => setState(() => _hasAbs = v),
                  ),
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Home delivery available'),
                    value: _deliveryAvailable,
                    onChanged: (v) => setState(() => _deliveryAvailable = v),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 8),
                    Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
                  ],
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _saving || _uploading ? null : _save,
                    child: _saving
                        ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                        : Text(_isEdit ? 'Save changes' : 'List bike'),
                  ),
                ],
              ),
            ),
    );
  }
}
