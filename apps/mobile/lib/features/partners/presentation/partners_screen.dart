import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';

import '../../../core/location/location_fix.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/widgets/empty_state.dart';
import '../data/partner_model.dart';
import '../data/partners_repository.dart';
import '../../../core/widgets/osm_attribution.dart';

/// "Find a service provider" — public "which BIKIE partners are near me" (ADR-036), mirroring
/// web's `NearbyPartnersPanel.tsx`. No session/membership required, unlike `NearbyRidersScreen`
/// (which needs reciprocal location sharing) — this only reads our own verified Partner table.
class PartnersScreen extends ConsumerStatefulWidget {
  const PartnersScreen({super.key});

  @override
  ConsumerState<PartnersScreen> createState() => _PartnersScreenState();
}

class _Badge extends StatelessWidget {
  const _Badge({required this.label, required this.color});

  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(label, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: color)),
    );
  }
}

class _PartnersScreenState extends ConsumerState<PartnersScreen> {
  bool _loading = false;
  String? _error;
  LocationFailure? _locationFailure;
  List<NearbyPartner>? _partners;
  LatLng? _center;

  Future<void> _findNearby() async {
    setState(() {
      _loading = true;
      _error = null;
      _locationFailure = null;
      _partners = null;
    });
    try {
      final fix = await getLocationFix();
      final position = fix.position;
      if (position == null) {
        setState(() {
          _locationFailure = fix.failure;
          _error = fix.failure!.message;
        });
        return;
      }
      final center = LatLng(position.latitude, position.longitude);
      final partners = await ref
          .read(partnersRepositoryProvider)
          .findNearby(position.latitude, position.longitude, eligibleOnly: true);
      setState(() {
        _center = center;
        _partners = partners;
      });
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } catch (_) {
      setState(() => _error = LocationFailure.unavailable.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _showPartnerDetails(NearbyPartner p) {
    showModalBottomSheet(
      context: context,
      builder: (context) => SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Flexible(
                  child: Text(p.businessName, style: Theme.of(context).textTheme.titleMedium, overflow: TextOverflow.ellipsis),
                ),
                const SizedBox(width: 8),
                if (p.verificationStatus == 'APPROVED')
                  const _Badge(label: '✓ Verified', color: Colors.green)
                else
                  const _Badge(label: '⚠ Unverified', color: Colors.amber),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              [
                partnerTypeLabels[p.type] ?? p.type,
                p.distanceMeters < 1000 ? '${p.distanceMeters.round()} m away' : '${(p.distanceMeters / 1000).toStringAsFixed(1)} km away',
              ].join(' · '),
            ),
            const SizedBox(height: 4),
            Text(
              p.isAvailable ? '🟢 Available' : '⚫ Unavailable',
              style: TextStyle(color: p.isAvailable ? Colors.green : Colors.grey, fontWeight: FontWeight.w600),
            ),
            const SizedBox(height: 10),
            Text(
              'Business location, not live GPS',
              style: Theme.of(context).textTheme.labelSmall?.copyWith(color: Colors.grey),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Service Providers')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            "See BIKIE's currently available mechanics, fuel delivery and rental Service Providers on a map — each with its verification status, so you know exactly who's been checked by BIKIE. Markers show each provider's registered business location, not a live GPS position.",
            style: Theme.of(context).textTheme.bodyMedium,
          ),
          const SizedBox(height: 12),
          ElevatedButton.icon(
            onPressed: _loading ? null : _findNearby,
            icon: const Icon(Icons.my_location, size: 18),
            label: Text(_loading ? 'Finding nearby Service Providers…' : 'Find Service Providers near me'),
          ),
          const SizedBox(height: 16),
          if (_error != null)
            EmptyState(
              icon: Icons.error_outline,
              title: "Couldn't load nearby Service Providers",
              message: _error,
              actionLabel: _locationFailure?.needsSettings == true ? 'Open Settings' : 'Retry',
              onAction: _locationFailure?.needsSettings == true
                  ? () => openLocationSettingsFor(_locationFailure!)
                  : _findNearby,
            ),
          if (_partners != null && _partners!.isEmpty)
            const EmptyState(
              icon: Icons.storefront_outlined,
              title: 'No available Service Providers found nearby right now',
            ),
          if (_partners != null && _partners!.isNotEmpty) ...[
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: SizedBox(
                height: 220,
                child: FlutterMap(
                  options: MapOptions(initialCenter: _center!, initialZoom: 12),
                  children: [
                    TileLayer(
                      urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                      userAgentPackageName: 'com.bikie.mobile',
                    ),
                    MarkerLayer(markers: [
                      Marker(
                        point: _center!,
                        width: 40,
                        height: 40,
                        child: const Icon(Icons.my_location, color: Colors.blue, size: 30),
                      ),
                      for (final p in _partners!)
                        Marker(
                          point: LatLng(p.latitude, p.longitude),
                          width: 40,
                          height: 40,
                          child: GestureDetector(
                            onTap: () => _showPartnerDetails(p),
                            child: const Icon(Icons.location_pin, color: Colors.red, size: 40),
                          ),
                        ),
                    ]),
                    const OsmAttribution(),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 6),
            Text(
              '📍 Pins mark each provider\'s business location, not their live position. Tap a pin for details.',
              style: Theme.of(context).textTheme.labelSmall?.copyWith(color: Colors.grey),
            ),
            const SizedBox(height: 12),
            ..._partners!.map(
              (p) => Card(
                child: ListTile(
                  leading: const CircleAvatar(child: Icon(Icons.storefront_outlined)),
                  title: Row(
                    children: [
                      Flexible(child: Text(p.businessName, overflow: TextOverflow.ellipsis)),
                      const SizedBox(width: 6),
                      if (p.verificationStatus == 'APPROVED')
                        const _Badge(label: '✓ Verified', color: Colors.green)
                      else
                        const _Badge(label: '⚠ Unverified', color: Colors.amber),
                    ],
                  ),
                  subtitle: Text(
                    [
                      partnerTypeLabels[p.type] ?? p.type,
                      p.city,
                      if (p.ratingCount > 0) '⭐ ${p.ratingAvg.toStringAsFixed(1)} (${p.ratingCount})',
                    ].join(' · '),
                  ),
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        p.distanceMeters < 1000
                            ? '${p.distanceMeters.round()} m'
                            : '${(p.distanceMeters / 1000).toStringAsFixed(1)} km',
                        style: Theme.of(context).textTheme.labelMedium,
                      ),
                      Text(
                        p.isAvailable ? '🟢 Available' : '⚫ Unavailable',
                        style: Theme.of(context).textTheme.labelSmall?.copyWith(
                              color: p.isAvailable ? Colors.green : null,
                            ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
