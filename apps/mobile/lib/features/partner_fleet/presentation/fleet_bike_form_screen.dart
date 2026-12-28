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

/// Add a new bike (`bikeId == null`) or edit one of the provider's own bikes, in four steps
/// (ADR-116): basics → photos & details → rules → review. A new bike or a draft can be saved as a
/// draft at any step once the basics are filled; Publish needs everything riders rely on.
/// Pops `true` after a successful save so the list can refresh.
class FleetBikeFormScreen extends ConsumerStatefulWidget {
  const FleetBikeFormScreen({super.key, this.bikeId});

  final String? bikeId;

  @override
  ConsumerState<FleetBikeFormScreen> createState() => _FleetBikeFormScreenState();
}

const _stepTitles = ['Basics', 'Photos & details', 'Rules', 'Review'];
const _fuelTypes = {'PETROL': 'Petrol', 'ELECTRIC': 'Electric', 'DIESEL': 'Diesel', 'CNG': 'CNG'};
const _transmissions = {'GEARED': 'Geared', 'GEARLESS': 'Gearless (scooter)'};

class _FleetBikeFormScreenState extends ConsumerState<FleetBikeFormScreen> {
  final _formKeys = List.generate(3, (_) => GlobalKey<FormState>());
  final _name = TextEditingController();
  final _brand = TextEditingController();
  final _city = TextEditingController();
  final _price = TextEditingController();
  final _deposit = TextEditingController();
  final _engineCc = TextEditingController();
  final _mileage = TextEditingController();
  final _description = TextEditingController();
  final _registration = TextEditingController();
  final _modelYear = TextEditingController();
  final _color = TextEditingController();
  final _kmLimit = TextEditingController();
  final _extraKmRate = TextEditingController();
  final _lateCharge = TextEditingController();
  final _minDays = TextEditingController(text: '1');
  final _maxDays = TextEditingController();
  final _helmetCount = TextEditingController();
  final _deliveryCharge = TextEditingController();

  String? _categoryId;
  String? _imageUrl;
  final List<String> _gallery = [];
  bool _hasAbs = false;
  bool _instantBooking = true;
  bool _helmetIncluded = true;
  bool _deliveryAvailable = false;
  int? _fuelTankLitres;
  String? _fuelType;
  String? _transmission;

  /// Null for a new bike; otherwise the status loaded from the server.
  ListingStatus? _status;

  int _step = 0;
  bool _loading = false;
  bool _uploading = false;
  bool _saving = false;
  String? _error;

  bool get _isEdit => widget.bikeId != null;

  /// New bikes and drafts get Save draft / Publish; a bike that's already out gets Save changes.
  bool get _isDraftFlow => !_isEdit || _status == ListingStatus.draft;

  List<TextEditingController> get _controllers => [
        _name, _brand, _city, _price, _deposit, _engineCc, _mileage, _description, _registration,
        _modelYear, _color, _kmLimit, _extraKmRate, _lateCharge, _minDays, _maxDays, _helmetCount,
        _deliveryCharge,
      ];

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
      String num0(num? v) => v == null ? '' : v.toStringAsFixed(0);
      setState(() {
        _name.text = bike.name;
        _brand.text = bike.brand;
        _city.text = bike.city;
        _price.text = num0(bike.pricePerDay);
        _deposit.text = num0(bike.securityDeposit);
        _engineCc.text = bike.engineCc?.toString() ?? '';
        _mileage.text = bike.mileageKmpl?.toString() ?? '';
        _description.text = bike.description ?? '';
        _registration.text = bike.registrationNumber ?? '';
        _modelYear.text = bike.modelYear?.toString() ?? '';
        _color.text = bike.color ?? '';
        _kmLimit.text = bike.kmLimitPerDay?.toString() ?? '';
        _extraKmRate.text = num0(bike.extraKmRate);
        _lateCharge.text = num0(bike.lateChargePerHour);
        _minDays.text = bike.minRentalDays.toString();
        _maxDays.text = bike.maxRentalDays?.toString() ?? '';
        _helmetCount.text = bike.helmetCount?.toString() ?? '';
        _deliveryCharge.text = num0(bike.deliveryCharge);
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
        _fuelType = _fuelTypes.containsKey(bike.fuelType) ? bike.fuelType : null;
        _transmission = _transmissions.containsKey(bike.transmission) ? bike.transmission : null;
        _status = bike.listingStatus ?? ListingStatus.live;
      });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    for (final c in _controllers) {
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

  List<String> get _missingForPublish => missingForPublish(
        name: _name.text,
        brand: _brand.text,
        categoryId: _categoryId,
        city: _city.text,
        pricePerDay: double.tryParse(_price.text),
        imageUrl: _imageUrl,
        gallery: _gallery,
        registrationNumber: _registration.text,
      );

  /// Every step's form is checked before saving; a step that fails is opened so the owner sees
  /// the red field.
  bool _validateAll() {
    for (var i = 0; i < _formKeys.length; i++) {
      final state = _formKeys[i].currentState;
      // A step that was never opened has no form state yet; its fields are checked when shown.
      if (state != null && !state.validate()) {
        setState(() => _step = i);
        return false;
      }
    }
    return true;
  }

  FleetBikeInput _buildInput() => FleetBikeInput(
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
        registrationNumber: _registration.text,
        modelYear: int.tryParse(_modelYear.text),
        fuelType: _fuelType,
        transmission: _transmission,
        color: _color.text,
        kmLimitPerDay: int.tryParse(_kmLimit.text),
        extraKmRate: double.tryParse(_extraKmRate.text),
        lateChargePerHour: double.tryParse(_lateCharge.text),
        minRentalDays: int.tryParse(_minDays.text) ?? 1,
        maxRentalDays: int.tryParse(_maxDays.text),
        helmetCount: _helmetIncluded ? int.tryParse(_helmetCount.text) : null,
        deliveryCharge: _deliveryAvailable ? double.tryParse(_deliveryCharge.text) : null,
      );

  /// [status] DRAFT or LIVE for a new bike or a draft; null for "Save changes" on a bike that's
  /// already out (its status isn't touched).
  Future<void> _save(ListingStatus? status) async {
    if (!_validateAll()) return;
    if (_imageUrl == null) {
      setState(() {
        _step = 0;
        _error = 'Add a main photo of the bike.';
      });
      return;
    }
    if (status == ListingStatus.live && _missingForPublish.isNotEmpty) {
      setState(() {
        _step = 3;
        _error = 'Finish the items above to publish, or save it as a draft.';
      });
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final repo = ref.read(partnerFleetRepositoryProvider);
      final input = _buildInput();
      if (_isEdit) {
        await repo.updateBike(widget.bikeId!, input, status: status);
      } else {
        await repo.createBike(input, status: status);
      }
      if (!mounted) return;
      final message = switch (status) {
        ListingStatus.draft => 'Draft saved',
        ListingStatus.live => 'Bike published',
        _ => 'Bike updated',
      };
      showAppToast(context, message, variant: AppToastVariant.success);
      context.pop(true);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _next() {
    final state = _formKeys.elementAtOrNull(_step)?.currentState;
    if (state != null && !state.validate()) return;
    if (_step == 0 && _imageUrl == null) {
      setState(() => _error = 'Add a main photo of the bike.');
      return;
    }
    setState(() {
      _error = null;
      _step = (_step + 1).clamp(0, _stepTitles.length - 1);
    });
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
    final title = !_isEdit ? 'Add a bike' : (_status == ListingStatus.draft ? 'Finish your draft' : 'Edit bike');
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                _StepHeader(step: _step, onTap: (i) => setState(() => _step = i)),
                Expanded(
                  child: IndexedStack(
                    index: _step,
                    children: [
                      _basicsStep(context),
                      _detailsStep(context),
                      _rulesStep(context),
                      _reviewStep(context),
                    ],
                  ),
                ),
                _bottomBar(context),
              ],
            ),
    );
  }

  Widget _bottomBar(BuildContext context) {
    final theme = Theme.of(context);
    final busy = _saving || _uploading;
    final last = _step == _stepTitles.length - 1;
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_error != null) ...[
              Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
              const SizedBox(height: 8),
            ],
            // Expanded buttons so the row fits a 360dp phone and large font settings.
            Row(
              children: [
                if (_step > 0)
                  IconButton(
                    tooltip: 'Back',
                    onPressed: busy ? null : () => setState(() => _step -= 1),
                    icon: const Icon(Icons.arrow_back),
                  ),
                if (_isDraftFlow) ...[
                  Expanded(
                    child: OutlinedButton(
                      key: const Key('fleet-form-save-draft'),
                      onPressed: busy ? null : () => _save(ListingStatus.draft),
                      child: const Text('Save draft', maxLines: 1, overflow: TextOverflow.ellipsis),
                    ),
                  ),
                  const SizedBox(width: 8),
                ],
                Expanded(
                  child: !last
                      ? FilledButton(
                          key: const Key('fleet-form-next'),
                          onPressed: busy ? null : _next,
                          child: const Text('Next', maxLines: 1, overflow: TextOverflow.ellipsis),
                        )
                      : FilledButton(
                          key: const Key('fleet-form-submit'),
                          onPressed: busy ? null : () => _save(_isDraftFlow ? ListingStatus.live : null),
                          child: _saving
                              ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                              : Text(
                                  _isDraftFlow ? 'Publish' : 'Save changes',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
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

  Widget _basicsStep(BuildContext context) {
    final theme = Theme.of(context);
    final categoriesAsync = ref.watch(categoriesProvider);
    final digitsOnly = [FilteringTextInputFormatter.digitsOnly];
    return Form(
      key: _formKeys[0],
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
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
          const SizedBox(height: 20),
          TextFormField(
            controller: _name,
            decoration: const InputDecoration(labelText: 'Bike name *', hintText: 'e.g. Royal Enfield Classic 350'),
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
        ],
      ),
    );
  }

  Widget _detailsStep(BuildContext context) {
    final theme = Theme.of(context);
    final digitsOnly = [FilteringTextInputFormatter.digitsOnly];
    final photos = {if (_imageUrl != null) _imageUrl!, ..._gallery}.length;
    final thisYear = DateTime.now().year;
    return Form(
      key: _formKeys[1],
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
        children: [
          Text('Photos ($photos of $minPublishPhotos needed to publish)', style: theme.textTheme.titleSmall),
          const SizedBox(height: 4),
          Text(
            'Front, back, both sides and the odometer help riders trust the listing.',
            style: theme.textTheme.bodySmall,
          ),
          const SizedBox(height: 8),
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
                  icon: _uploading
                      ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.photo_library_outlined),
                  label: Text('More photos (${_gallery.length}/8)'),
                ),
            ],
          ),
          const SizedBox(height: 20),
          TextFormField(
            controller: _registration,
            textCapitalization: TextCapitalization.characters,
            decoration: const InputDecoration(
              labelText: 'Registration number',
              hintText: 'e.g. RJ14 AB 1234',
              helperText: 'Needed to publish. Riders don\'t see it.',
            ),
            validator: (v) {
              final t = (v ?? '').trim();
              if (t.isEmpty) return null;
              if (t.length < 4 || t.length > 15 || !RegExp(r'^[A-Za-z0-9 -]+$').hasMatch(t)) {
                return 'Use 4–15 letters, numbers, spaces or hyphens';
              }
              return null;
            },
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: TextFormField(
                  controller: _modelYear,
                  keyboardType: TextInputType.number,
                  inputFormatters: digitsOnly,
                  decoration: const InputDecoration(labelText: 'Model year'),
                  validator: (v) => _optionalInt(v, min: 1990, max: thisYear + 1),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: TextFormField(
                  controller: _color,
                  maxLength: 40,
                  decoration: const InputDecoration(labelText: 'Colour', counterText: ''),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            initialValue: _fuelType,
            decoration: const InputDecoration(labelText: 'Fuel'),
            items: [for (final e in _fuelTypes.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
            onChanged: (v) => setState(() => _fuelType = v),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            initialValue: _transmission,
            decoration: const InputDecoration(labelText: 'Gear type'),
            items: [for (final e in _transmissions.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
            onChanged: (v) => setState(() => _transmission = v),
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
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('ABS'),
            value: _hasAbs,
            onChanged: (v) => setState(() => _hasAbs = v),
          ),
        ],
      ),
    );
  }

  Widget _rulesStep(BuildContext context) {
    final digitsOnly = [FilteringTextInputFormatter.digitsOnly];
    return Form(
      key: _formKeys[2],
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
        children: [
          Row(
            children: [
              Expanded(
                child: TextFormField(
                  controller: _minDays,
                  keyboardType: TextInputType.number,
                  inputFormatters: digitsOnly,
                  decoration: const InputDecoration(labelText: 'Minimum days'),
                  validator: (v) => (v == null || v.isEmpty) ? null : _optionalInt(v, min: 1, max: 90),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: TextFormField(
                  controller: _maxDays,
                  keyboardType: TextInputType.number,
                  inputFormatters: digitsOnly,
                  decoration: const InputDecoration(labelText: 'Maximum days', hintText: 'No limit'),
                  validator: (v) {
                    final range = _optionalInt(v, min: 1, max: 365);
                    if (range != null) return range;
                    final max = int.tryParse(v ?? '');
                    final min = int.tryParse(_minDays.text) ?? 1;
                    if (max != null && max < min) return 'Can\'t be less than the minimum';
                    return null;
                  },
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: TextFormField(
                  controller: _kmLimit,
                  keyboardType: TextInputType.number,
                  inputFormatters: digitsOnly,
                  decoration: const InputDecoration(labelText: 'Km limit per day', hintText: 'Unlimited'),
                  validator: (v) => _optionalInt(v, min: 10, max: 2000),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: TextFormField(
                  controller: _extraKmRate,
                  keyboardType: TextInputType.number,
                  inputFormatters: digitsOnly,
                  decoration: const InputDecoration(labelText: 'Extra km (₹/km)'),
                  validator: (v) => _optionalInt(v, min: 0, max: 1000),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          TextFormField(
            controller: _lateCharge,
            keyboardType: TextInputType.number,
            inputFormatters: digitsOnly,
            decoration: const InputDecoration(labelText: 'Late return charge (₹/hour)'),
            validator: (v) => _optionalInt(v, min: 0, max: 5000),
          ),
          const SizedBox(height: 8),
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
          if (_helmetIncluded)
            TextFormField(
              controller: _helmetCount,
              keyboardType: TextInputType.number,
              inputFormatters: digitsOnly,
              decoration: const InputDecoration(labelText: 'How many helmets', hintText: '1'),
              validator: (v) => _optionalInt(v, min: 0, max: 4),
            ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Home delivery available'),
            value: _deliveryAvailable,
            onChanged: (v) => setState(() => _deliveryAvailable = v),
          ),
          if (_deliveryAvailable)
            TextFormField(
              controller: _deliveryCharge,
              keyboardType: TextInputType.number,
              inputFormatters: digitsOnly,
              decoration: const InputDecoration(labelText: 'Delivery charge (₹)', hintText: 'Free'),
              validator: (v) => _optionalInt(v, min: 0, max: 10000),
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
        ],
      ),
    );
  }

  Widget _reviewStep(BuildContext context) {
    final theme = Theme.of(context);
    final missing = _missingForPublish;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
      children: [
        if (_status == ListingStatus.hidden)
          Card(
            color: theme.colorScheme.errorContainer,
            child: const Padding(
              padding: EdgeInsets.all(12),
              child: Text('BIKIE has hidden this bike. You can still edit it; contact support to show it again.'),
            ),
          ),
        if (_isDraftFlow) ...[
          Text(
            missing.isEmpty ? 'Ready to publish' : 'Before you publish',
            style: theme.textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          if (missing.isEmpty)
            const ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Icon(Icons.check_circle, color: Colors.green),
              title: Text('Riders will see this bike as soon as you publish.'),
            )
          else
            for (final item in missing)
              ListTile(
                key: Key('fleet-form-missing-$item'),
                contentPadding: EdgeInsets.zero,
                dense: true,
                leading: Icon(Icons.radio_button_unchecked, color: theme.colorScheme.error),
                title: Text(item),
              ),
          const SizedBox(height: 8),
          Text(
            'Not ready? Save it as a draft. Riders don\'t see drafts.',
            style: theme.textTheme.bodySmall,
          ),
        ] else
          Text('Check your changes, then save.', style: theme.textTheme.titleMedium),
        const Divider(height: 32),
        _summaryRow('Bike', '${_brand.text} ${_name.text}'.trim()),
        _summaryRow('City', _city.text),
        _summaryRow('Price per day', _price.text.isEmpty ? '' : '₹${_price.text}'),
        _summaryRow('Deposit', _deposit.text.isEmpty ? '₹2000 (default)' : '₹${_deposit.text}'),
        _summaryRow('Registration', _registration.text.toUpperCase()),
        _summaryRow(
          'Rental length',
          _maxDays.text.isEmpty ? 'At least ${_minDays.text.isEmpty ? 1 : _minDays.text} day(s)' : '${_minDays.text}–${_maxDays.text} days',
        ),
        _summaryRow('Km limit', _kmLimit.text.isEmpty ? 'Unlimited' : '${_kmLimit.text} km/day'),
      ],
    );
  }

  Widget _summaryRow(String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(width: 120, child: Text(label, style: Theme.of(context).textTheme.bodySmall)),
            Expanded(child: Text(value.isEmpty ? '—' : value)),
          ],
        ),
      );
}

class _StepHeader extends StatelessWidget {
  const _StepHeader({required this.step, required this.onTap});

  final int step;
  final ValueChanged<int> onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Step ${step + 1} of ${_stepTitles.length}: ${_stepTitles[step]}',
            style: theme.textTheme.titleSmall,
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              for (var i = 0; i < _stepTitles.length; i++)
                Expanded(
                  child: GestureDetector(
                    // Going back is free; moving ahead goes through Next so each step is checked.
                    onTap: i < step ? () => onTap(i) : null,
                    child: Container(
                      height: 4,
                      margin: EdgeInsets.only(right: i == _stepTitles.length - 1 ? 0 : 4),
                      decoration: BoxDecoration(
                        color: i <= step ? theme.colorScheme.primary : theme.colorScheme.outlineVariant,
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
