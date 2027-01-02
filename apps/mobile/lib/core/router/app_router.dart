import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/account_type_request/presentation/account_type_request_screen.dart';
import '../../features/auth/domain/auth_controller.dart';
import '../../features/auth/domain/auth_state.dart';
import '../../features/auth/domain/role_provider.dart';
import '../../features/auth/presentation/login_screen.dart';
import '../../features/auth/presentation/signup_screen.dart';
import '../../features/bikes/presentation/bike_detail_screen.dart';
import '../../features/bikes/presentation/bikes_list_screen.dart';
import '../../features/billing/presentation/billing_history_screen.dart';
import '../../features/billing/presentation/invoice_detail_screen.dart';
import '../../features/bookings/presentation/bookings_screen.dart';
import '../../features/destinations/presentation/destination_detail_screen.dart';
import '../../features/destinations/presentation/destinations_list_screen.dart';
import '../../features/home/presentation/home_screen.dart';
import '../../features/membership/presentation/membership_screen.dart';
import '../../features/messaging/presentation/conversation_thread_screen.dart';
import '../../features/messaging/presentation/conversations_list_screen.dart';
import '../../features/nearby_riders/presentation/nearby_riders_screen.dart';
import '../../features/partners/presentation/partners_screen.dart';
import '../../features/notifications/presentation/notifications_screen.dart';
import '../../features/onboarding/data/partner_profile_model.dart';
import '../../features/onboarding/presentation/become_provider_screen.dart';
import '../../features/onboarding/presentation/intro_screen.dart';
import '../../features/onboarding/presentation/partner_onboarding_screen.dart';
import '../../features/onboarding/presentation/rider_onboarding_screen.dart';
import '../../features/onboarding/presentation/welcome_screen.dart';
import '../../features/partner_dashboard/presentation/partner_active_screen.dart';
import '../../features/partner_dashboard/presentation/partner_history_screen.dart';
import '../../features/partner_fleet/presentation/bike_blocks_screen.dart';
import '../../features/partner_fleet/presentation/bike_papers_screen.dart';
import '../../features/partner_fleet/presentation/fleet_bike_form_screen.dart';
import '../../features/partner_fleet/presentation/partner_bookings_screen.dart';
import '../../features/partner_fleet/presentation/partner_earnings_screen.dart';
import '../../features/partner_fleet/presentation/partner_fleet_screen.dart';
import '../../features/partner_dashboard/presentation/partner_home_screen.dart';
import '../../features/partner_dashboard/presentation/partner_requests_screen.dart';
import '../../features/partner_dashboard/presentation/partner_sos_request_screen.dart';
import '../../features/partner_membership/presentation/partner_membership_screen.dart';
import '../../features/profile/presentation/profile_screen.dart';
import '../../features/referrals/presentation/referrals_screen.dart';
import '../../features/ride_room/presentation/ride_room_screen.dart';
import '../../features/sos/presentation/sos_detail_screen.dart';
import '../../features/sos/presentation/sos_history_screen.dart';
import '../../features/sos/presentation/sos_screen.dart';
import '../../features/trips/presentation/create_ride_screen.dart';
import '../../features/trips/presentation/my_rides_screen.dart';
import '../../features/trips/presentation/ride_requests_screen.dart';
import '../../features/trips/presentation/trip_detail_screen.dart';
import '../../features/trips/presentation/trips_list_screen.dart';
import '../../features/wishlist/presentation/wishlist_screen.dart';
import '../providers.dart';
import '../widgets/app_shell.dart';

/// The only screens a logged-out visitor can reach — every other route
/// requires a session. This is a deliberate mobile-only posture (the web
/// allows anonymous marketing browsing) per explicit product direction: the
/// app should walk a logged-out visitor through Intro → Welcome → Login/OTP
/// before anything else, not offer a free-browse path around it.
const _preAuthPaths = {'/intro', '/welcome', '/login', '/signup'};

/// Mirrors `apps/web/app/(main)/partner/layout.tsx`'s gate: these screens all call
/// capability-gated `/api/partner/**` routes (`requirePartnerCapability`, needs an existing,
/// non-SUSPENDED `Partner` row), so a SERVICE_PROVIDER-accountType account with no profile yet
/// — freshly approved via an Account Type Change Request, or a brand-new signup who abandoned
/// the onboarding form — must be sent to create one first, not shown a raw 403 from one of these.
const _partnerOperationalPaths = {
  '/',
  '/partner/requests',
  '/partner/active',
  '/sos',
  '/partner/history',
  '/partner/fleet',
  '/partner/bookings',
  '/partner/earnings',
};

/// True while Login/Signup is finishing a flow that continues *after* the session already exists
/// (Signup: apply the chosen account type, then open onboarding; Login: show the "already
/// registered as …" role-mismatch step). While set, the redirect below does not bounce an
/// authenticated user off `/login` / `/signup`, so the screen stays mounted and can finish.
/// The screen clears it once it has navigated away (or the flow failed).
final authFlowInProgressProvider = StateProvider<bool>((ref) => false);

class _RouterRefresh extends ChangeNotifier {
  void notify() => notifyListeners();
}

/// Created ONCE for the app's lifetime. It used to `ref.watch` auth state and rebuild a brand-new
/// GoRouter on every login/logout/account-type change, which reset the whole navigation stack and
/// disposed the Login/Signup screen in the middle of its own post-login steps (new Riders never
/// saw onboarding; a Service Provider signup could stop before its account type was applied).
/// Auth changes now only re-run [GoRouter.redirect] via `refreshListenable`.
final routerProvider = Provider<GoRouter>((ref) {
  final refresh = _RouterRefresh();
  ref.onDispose(refresh.dispose);
  ref.listen(
    authControllerProvider.select((s) => (s.status, s.user?.accountType, s.user?.partnerStatus)),
    (_, __) => refresh.notify(),
  );
  ref.listen(hasSeenIntroProvider, (_, __) => refresh.notify());
  ref.listen(authFlowInProgressProvider, (_, __) => refresh.notify());

  final String initialLocation;
  if (ref.read(authControllerProvider).status == AuthStatus.authenticated) {
    initialLocation = '/';
  } else {
    initialLocation = ref.read(hasSeenIntroProvider) ? '/welcome' : '/intro';
  }

  return GoRouter(
    initialLocation: initialLocation,
    refreshListenable: refresh,
    redirect: (context, state) {
      final auth = ref.read(authControllerProvider);
      final authStatus = auth.status;
      if (authStatus == AuthStatus.unknown) return null;
      final hasSeenIntro = ref.read(hasSeenIntroProvider);
      // ADR-044/053: a Service Provider-accountType account gets a purpose-built Emergency
      // Assistance Dashboard instead of the renter marketplace Home/SOS screens — branched by
      // `_RoleRoute` below rather than as a second parallel route tree. `accountType` is
      // server-authoritative and mutually exclusive (ADR-053).
      final isPartner = isServiceProviderAccountType(auth.user?.accountType);
      final needsPartnerOnboarding = isPartner && auth.user?.partnerStatus == null;

      final path = state.matchedLocation;
      final isAuthenticated = authStatus == AuthStatus.authenticated;
      final isPreAuthPath = _preAuthPaths.contains(path);

      if (!isAuthenticated && !isPreAuthPath) {
        return hasSeenIntro ? '/welcome' : '/intro';
      }
      if (isAuthenticated && isPreAuthPath) {
        final finishingAuthFlow = ref.read(authFlowInProgressProvider) && (path == '/login' || path == '/signup');
        return finishingAuthFlow ? null : '/';
      }
      final isPartnerOperationalPath = _partnerOperationalPaths.contains(path) || path.startsWith('/sos/');
      if (needsPartnerOnboarding && isPartnerOperationalPath && path != '/partner-onboarding') {
        return '/partner-onboarding';
      }
      return null;
    },
    routes: [
      GoRoute(path: '/intro', builder: (context, state) => const IntroScreen()),
      GoRoute(path: '/welcome', builder: (context, state) => const WelcomeScreen()),
      GoRoute(path: '/login', builder: (context, state) => const LoginScreen()),
      GoRoute(path: '/signup', builder: (context, state) => const SignupScreen()),
      ShellRoute(
        builder: (context, state, child) => AppShell(child: child),
        routes: [
          GoRoute(
            path: '/',
            builder: (context, state) => const _RoleRoute(partner: PartnerHomeScreen(), rider: HomeScreen()),
          ),
          GoRoute(path: '/trips', builder: (context, state) => const TripsListScreen()),
          GoRoute(path: '/bikes', builder: (context, state) => const BikesListScreen()),
          GoRoute(path: '/bookings', builder: (context, state) => const BookingsScreen()),
          GoRoute(path: '/profile', builder: (context, state) => const ProfileScreen()),
          GoRoute(path: '/partner/requests', builder: (context, state) => const PartnerRequestsScreen()),
          GoRoute(path: '/partner/active', builder: (context, state) => const PartnerActiveScreen()),
          // ADR-123: inside the shell so it can be the rental providers' Bookings tab.
          GoRoute(path: '/partner/bookings', builder: (context, state) => const PartnerBookingsScreen()),
          GoRoute(path: '/messages', builder: (context, state) => const ConversationsListScreen()),
          GoRoute(
            path: '/messages/:id',
            builder: (context, state) => ConversationThreadScreen(conversationId: state.pathParameters['id']!),
          ),
        ],
      ),
      GoRoute(
        path: '/bikes/:slug',
        builder: (context, state) => BikeDetailScreen(slug: state.pathParameters['slug']!),
      ),
      GoRoute(path: '/destinations', builder: (context, state) => const DestinationsListScreen()),
      GoRoute(
        path: '/destinations/:slug',
        builder: (context, state) => DestinationDetailScreen(slug: state.pathParameters['slug']!),
      ),
      GoRoute(path: '/trips/create', builder: (context, state) => const CreateRideScreen()),
      GoRoute(
        path: '/trips/:slug',
        builder: (context, state) => TripDetailScreen(slug: state.pathParameters['slug']!),
      ),
      GoRoute(
        path: '/trips/:slug/room',
        builder: (context, state) => RideRoomScreen(slug: state.pathParameters['slug']!),
      ),
      GoRoute(path: '/rides/mine', builder: (context, state) => const MyRidesScreen()),
      GoRoute(path: '/notifications', builder: (context, state) => const NotificationsScreen()),
      GoRoute(path: '/requests', builder: (context, state) => const RideRequestsScreen()),
      GoRoute(path: '/wishlist', builder: (context, state) => const WishlistScreen()),
      // ADR-044/audit fix: `/sos` is the Rider SOS *creation* screen (Red/Amber panic cards) — a
      // Service Provider must never land here (deep-link fallback, a stale bookmark, a typed
      // URL). Route them to their own Requests list instead, same branching approach as `/`
      // and `/sos/:id` below.
      GoRoute(
        path: '/sos',
        builder: (context, state) => const _RoleRoute(partner: PartnerRequestsScreen(), rider: SosScreen()),
      ),
      GoRoute(path: '/sos/nearby-riders', builder: (context, state) => const NearbyRidersScreen()),
      GoRoute(path: '/partners', builder: (context, state) => const PartnersScreen()),
      GoRoute(path: '/sos/history', builder: (context, state) => const SosHistoryScreen()),
      GoRoute(path: '/partner/history', builder: (context, state) => const PartnerHistoryScreen()),
      GoRoute(path: '/partner/fleet', builder: (context, state) => const PartnerFleetScreen()),
      GoRoute(path: '/partner/fleet/new', builder: (context, state) => const FleetBikeFormScreen()),
      GoRoute(
        path: '/partner/fleet/:id/edit',
        builder: (context, state) => FleetBikeFormScreen(bikeId: state.pathParameters['id']),
      ),
      GoRoute(
        path: '/partner/fleet/:id/blocks',
        builder: (context, state) => BikeBlocksScreen(
          bikeId: state.pathParameters['id']!,
          bikeName: state.extra is String ? state.extra as String : null,
        ),
      ),
      GoRoute(
        path: '/partner/fleet/:id/papers',
        builder: (context, state) => BikePapersScreen(
          bikeId: state.pathParameters['id']!,
          bikeName: state.extra is String ? state.extra as String : null,
        ),
      ),
      // ADR-119
      GoRoute(path: '/partner/earnings', builder: (context, state) => const PartnerEarningsScreen()),
      GoRoute(
        path: '/sos/:id',
        builder: (context, state) => _RoleRoute(
          partner: PartnerSosRequestScreen(alertId: state.pathParameters['id']!),
          rider: SosDetailScreen(alertId: state.pathParameters['id']!),
        ),
      ),
      GoRoute(path: '/onboarding', builder: (context, state) => const RiderOnboardingScreen()),
      GoRoute(
        path: '/partner-onboarding',
        builder: (context, state) => PartnerOnboardingScreen(initialProfile: state.extra as PartnerProfileSummary?),
      ),
      // ADR-046b — the "Become a Service Provider" state-machine screen (NOT_APPLIED through
      // APPROVED/REJECTED/SUSPENDED), reachable from Profile regardless of current mode.
      GoRoute(path: '/become-provider', builder: (context, state) => const BecomeProviderScreen()),
      GoRoute(path: '/membership', builder: (context, state) => const MembershipScreen()),
      GoRoute(path: '/partner-membership', builder: (context, state) => const PartnerMembershipScreen()),
      // ADR-070 — read-only membership payment / invoice history (both account types).
      GoRoute(path: '/billing', builder: (context, state) => const BillingHistoryScreen()),
      GoRoute(
        path: '/billing/:id',
        builder: (context, state) => InvoiceDetailScreen(invoiceId: state.pathParameters['id']!),
      ),
      GoRoute(path: '/referrals', builder: (context, state) => const ReferralsScreen()),
      GoRoute(path: '/account-type-request', builder: (context, state) => const AccountTypeRequestScreen()),
    ],
  );
});

/// Picks the Service Provider or Rider screen for a shared path, and follows `accountType`
/// changes live (the router itself is no longer rebuilt when the session changes).
class _RoleRoute extends ConsumerWidget {
  const _RoleRoute({required this.partner, required this.rider});

  final Widget partner;
  final Widget rider;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final accountType = ref.watch(authControllerProvider.select((s) => s.user?.accountType));
    return isServiceProviderAccountType(accountType) ? partner : rider;
  }
}
