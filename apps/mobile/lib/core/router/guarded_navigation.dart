import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';

/// `context.push` guarded against a double-tap: if this screen is no longer the topmost route —
/// because a first tap already started a push transition — a repeat call before that transition
/// lands is a no-op instead of pushing a second page under go_router's same page key. Without
/// this, two near-simultaneous taps on the same button (easy on a laggy/cracked screen) crash
/// Flutter's Navigator with `'!keyReservation.contains(key)': is not true` — the two pages collide
/// on one GlobalKey in the same frame. Use this everywhere a tap/press handler calls `push`;
/// `go`/`pushReplacement` replace the current route rather than stacking a new one, so they don't
/// share this failure mode and don't need the guard.
extension GuardedPush on BuildContext {
  Future<T?> pushGuarded<T extends Object?>(String location, {Object? extra}) {
    if (ModalRoute.of(this)?.isCurrent != true) return Future<T?>.value();
    return push<T>(location, extra: extra);
  }
}
