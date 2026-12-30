import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/widgets/app_network_image.dart';
import '../../../core/widgets/app_toast.dart';
import '../../bikes/data/category_model.dart';
import '../../bikes/domain/bike_providers.dart';
import '../../bikes/presentation/widgets/bike_icon.dart';
import '../data/partner_fleet_models.dart';
import '../data/partner_fleet_repository.dart';
import '../domain/partner_fleet_providers.dart';

/// Add a new bike (`bikeId == null`) or edit one of the provider's own bikes, in four steps
/// (ADR-116): bike → details → rules → review. ADR-120: the bike is picked from the shared
/// company + model list (or typed in under "Other"); the provider uploads no photos — riders see
/// the model's one common photo (set by BIKIE) or the category icon. A new bike or a
/// draft can be saved as a draft at any step once the basics are filled; Publish needs everything
/// riders rely on. Pops `true` after a successful save so the list can refresh.
class FleetBikeFormScreen extends ConsumerStatefulWidget {
  const FleetBikeFormScreen({super.key, this.bikeId});

  final String? bikeId;

  @override
  ConsumerState<FleetBikeFormScreen> createState() => _FleetBikeFormScreenState();
}

const _stepTitles = ['Bike', 'Details', 'Rules', 'Review'];

/// The "Other" entry in the company and model pickers.
const _kOther = '__other__';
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

  /// ADR-120 — the company picked from the list, or [_kOther] to type one in.
  String? _brandPick;

  /// The catalog model picked (null with "Other" or before picking).
  String? _modelId;

  /// The company is from the list but its model isn't: the model name is typed in.
  bool _otherModel = false;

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
        // A bike listed from the model list reopens on that model; anything older or typed in
        // opens under "Other" with its name, company and category as saved.
        _modelId = bike.modelId;
        _brandPick = bike.modelId != null ? bike.brand : _kOther;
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

  /// Typed-in make/model/category ("Other") instead of a model from the list.
  bool get _isOther => _brandPick == _kOther || _otherModel;

  void _pickBrand(String? brand) {
    setState(() {
      _brandPick = brand;
      _modelId = null;
      _otherModel = false;
      _brand.text = brand == null || brand == _kOther ? '' : brand;
      _name.clear();
    });
  }

  void _pickModel(String? id, List<BikeModelOption> models, List<CategoryModel> categories) {
    setState(() {
      if (id == _kOther) {
        _modelId = null;
        _otherModel = true;
        _name.clear();
        return;
      }
      final model = models.where((m) => m.id == id).firstOrNull;
      _otherModel = false;
      _modelId = model?.id;
      if (model == null) return;
      _brand.text = model.brand;
      _name.text = model.name;
      _categoryId = categories.where((c) => c.type == model.category).firstOrNull?.id ?? _categoryId;
      // Specs start from the model; anything the owner already typed stays.
      if (_engineCc.text.isEmpty && model.engineCc != null) _engineCc.text = '${model.engineCc}';
      if (_fuelType == null && _fuelTypes.containsKey(model.fuelType)) _fuelType = model.fuelType;
      if (_transmission == null && _transmissions.containsKey(model.transmission)) _transmission = model.transmission;
    });
  }

  List<String> get _missingForPublish => missingForPublish(
        modelId: _isOther ? null : _modelId,
        name: _name.text,
        brand: _brand.text,
        categoryId: _categoryId,
        city: _city.text,
        pricePerDay: double.tryParse(_price.text),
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
        modelId: _isOther ? null : _modelId,
        name: _name.text,
        brand: _brandPick != null && _brandPick != _kOther ? _brandPick! : _brand.text,
        categoryId: _categoryId ?? '',
        city: _city.text,
        pricePerDay: double.parse(_price.text),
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
    final busy = _saving;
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
    final modelsAsync = ref.watch(bikeModelsProvider);
    final digitsOnly = [FilteringTextInputFormatter.digitsOnly];
    return Form(
      key: _formKeys[0],
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
        children: [
          ...categoriesAsync.when(
            data: (cats) => cats.isEmpty
                ? [
                    Text(
                      'No bike categories are set up yet, so bikes can\'t be added right now. Please contact BIKIE support.',
                      style: TextStyle(color: theme.colorScheme.error),
                    ),
                  ]
                : modelsAsync.when(
                    data: (models) => _bikePicker(theme, models, cats),
                    loading: () => const [LinearProgressIndicator()],
                    // Without the list the owner can still type the bike in.
                    error: (_, _) => _bikePicker(theme, const [], cats),
                  ),
            loading: () => const [LinearProgressIndicator()],
            error: (_, _) => const [Text("Couldn't load categories. Pull back and try again.")],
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

  /// ADR-120 — company, then its model, from the shared list; "Other" in either opens typed
  /// fields (and a category picker, since the server can't work it out).
  List<Widget> _bikePicker(ThemeData theme, List<BikeModelOption> models, List<CategoryModel> cats) {
    // A bike keeps a model BIKIE later took off the list: show it (and its company) anyway.
    final keptModel = _modelId != null && !models.any((m) => m.id == _modelId);
    final brands = {for (final m in models) m.brand, if (keptModel && _brandPick != null) _brandPick!}.toList()..sort();
    final brandValue = _brandPick == _kOther || brands.contains(_brandPick) ? _brandPick : null;
    final brandModels = [for (final m in models) if (m.brand == brandValue) m];
    final modelValue = _otherModel ? _kOther : (keptModel || brandModels.any((m) => m.id == _modelId) ? _modelId : null);
    final listBrand = brandValue != null && brandValue != _kOther;
    return [
      DropdownButtonFormField<String>(
        key: const Key('fleet-form-brand'),
        initialValue: brandValue,
        isExpanded: true,
        decoration: const InputDecoration(labelText: 'Company *'),
        items: [
          for (final b in brands) DropdownMenuItem(value: b, child: Text(b)),
          const DropdownMenuItem(value: _kOther, child: Text('Other (not in the list)')),
        ],
        onChanged: _pickBrand,
        validator: (v) => v == null ? 'Pick the company' : null,
      ),
      if (listBrand) ...[
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          // A new key per company resets the picked model when the company changes.
          key: Key('fleet-form-model-$brandValue'),
          initialValue: modelValue,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Model *'),
          items: [
            for (final m in brandModels) DropdownMenuItem(value: m.id, child: Text(m.name)),
            if (keptModel) DropdownMenuItem(value: _modelId, child: Text(_name.text)),
            const DropdownMenuItem(value: _kOther, child: Text('Other (not in the list)')),
          ],
          onChanged: (v) => _pickModel(v, models, cats),
          validator: (v) => v == null ? 'Pick the model' : null,
        ),
        if (!_isOther && brandModels.any((m) => m.id == modelValue))
          _modelPhotoPreview(theme, brandModels.firstWhere((m) => m.id == modelValue)),
      ],
      if (_isOther) ...[
        if (_brandPick == _kOther) ...[
          const SizedBox(height: 12),
          TextFormField(
            key: const Key('fleet-form-brand-text'),
            controller: _brand,
            decoration: const InputDecoration(labelText: 'Company name *'),
            validator: _required,
          ),
        ],
        const SizedBox(height: 12),
        TextFormField(
          key: const Key('fleet-form-model-text'),
          controller: _name,
          decoration: const InputDecoration(labelText: 'Model name *', hintText: 'e.g. Activa 6G'),
          validator: _required,
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          key: const Key('fleet-form-category'),
          initialValue: cats.any((c) => c.id == _categoryId) ? _categoryId : null,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Category *'),
          items: [for (final c in cats) DropdownMenuItem(value: c.id, child: Text(c.name))],
          onChanged: (v) => setState(() => _categoryId = v),
          validator: (v) => v == null ? 'Pick a category' : null,
        ),
        const SizedBox(height: 4),
        Text(
          'BIKIE can add this model to the list later so others can pick it.',
          style: theme.textTheme.bodySmall,
        ),
      ],
    ];
  }

  /// What riders will see on the listing: the model's common photo, or its category icon.
  Widget _modelPhotoPreview(ThemeData theme, BikeModelOption model) => Padding(
        key: const Key('fleet-form-model-photo'),
        padding: const EdgeInsets.only(top: 12),
        child: Row(
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: AppNetworkImage(
                model.imageUrl,
                width: 64,
                height: 48,
                fit: BoxFit.cover,
                fallbackIcon: bikeIconFor(model.categorySlug),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                'Riders see this ${model.imageUrl != null ? 'photo' : 'icon'} on your listing.',
                style: theme.textTheme.bodySmall,
              ),
            ),
          ],
        ),
      );

  Widget _detailsStep(BuildContext context) {
    final digitsOnly = [FilteringTextInputFormatter.digitsOnly];
    final thisYear = DateTime.now().year;
    return Form(
      key: _formKeys[1],
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
        children: [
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
            // Keyed on the value so a model picked on step 1 shows here.
            key: ValueKey('fleet-form-fuel-$_fuelType'),
            initialValue: _fuelType,
            decoration: const InputDecoration(labelText: 'Fuel'),
            items: [for (final e in _fuelTypes.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
            onChanged: (v) => setState(() => _fuelType = v),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            key: ValueKey('fleet-form-gears-$_transmission'),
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
        _summaryRow('Bike', '${_brandPick != null && _brandPick != _kOther ? _brandPick : _brand.text} ${_name.text}'.trim()),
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
