import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/network/api_exception.dart';
import '../data/auth_repository.dart';
import '../data/msg91_otp_repository.dart';
import '../domain/auth_controller.dart';
import '../../../core/router/app_router.dart';
import '../domain/role_provider.dart';
import '../../../core/widgets/app_logo.dart';
import '../../../core/widgets/app_toast.dart';
import '../../legal/data/legal_models.dart';
import '../../legal/domain/legal_providers.dart';
import '../../legal/presentation/legal_consent_checkbox.dart';
import 'widgets/dev_otp_banner.dart';
import 'widgets/otp_channel_toggle.dart';
import 'widgets/phone_number_field.dart';
import 'widgets/resend_countdown.dart';

const _accountExistsError = 'ACCOUNT_EXISTS';

/// `/signup` — phone + OTP, mirroring the web (ADR-013/ADR-015). Name and
/// the fuller rider-profile onboarding form are collected later on web
/// (`/onboarding`) — that screen doesn't exist on mobile yet (a separate,
/// larger feature), so a brand-new mobile signup goes straight to Home with
/// just the role from `/welcome` applied, keeping Better Auth's placeholder
/// name (the phone number itself) until Settings/onboarding is built.
class SignupScreen extends ConsumerStatefulWidget {
  const SignupScreen({super.key});

  @override
  ConsumerState<SignupScreen> createState() => _SignupScreenState();
}

class _SignupScreenState extends ConsumerState<SignupScreen> with ResendCountdownMixin<SignupScreen> {
  String _step = 'phone'; // 'phone' | 'otp'

  String _localNumber = '';
  String _phoneNumber = '';
  bool? _exists;
  final _otpController = TextEditingController();
  // ADR-057 — see login_screen.dart's identical fields.
  OtpChannel _otpChannel = OtpChannel.sms;
  String? _reqId;

  String? _error;
  String? _devOtp;
  bool _sendingOtp = false;
  bool _verifying = false;

  // ADR-090 — explicit consent to the currently published legal versions. Never pre-checked.
  // [_consentedLegal] is the exact set of versions that was on screen when the user checked the
  // box and sent the code; that is what gets sent as consent when the account is created.
  bool _legalAccepted = false;
  CurrentLegalDocuments? _consentedLegal;

  /// See [authFlowInProgressProvider]: keeps this screen mounted while it finishes the steps
  /// that run after the session already exists (apply account type, open onboarding).
  late final StateController<bool> _authFlow;

  @override
  void initState() {
    super.initState();
    _authFlow = ref.read(authFlowInProgressProvider.notifier);
  }

  @override
  void dispose() {
    // Deferred: providers must not be modified while the widget tree is being torn down.
    final authFlow = _authFlow;
    Future.microtask(() {
      if (authFlow.mounted) authFlow.state = false;
    });
    _otpController.dispose();
    super.dispose();
  }

  Future<void> _fetchDevOtp(String phone) async {
    final code = await ref.read(authRepositoryProvider).fetchDevOtp(phone);
    if (mounted) setState(() => _devOtp = code);
  }

  Future<void> _sendCode() async {
    setState(() => _error = null);
    final normalized = composePhoneNumber(_localNumber);
    if (normalized == null) {
      setState(() => _error = 'Enter a 10-digit phone number.');
      return;
    }
    // Checked before any OTP is sent — a signup the server rejects for missing consent would
    // otherwise burn the code.
    final legal = ref.read(currentLegalDocumentsProvider).valueOrNull;
    if (!_legalAccepted || legal == null) {
      setState(() => _error = legalConsentRequiredMessage);
      return;
    }
    setState(() => _sendingOtp = true);
    try {
      final repo = ref.read(authRepositoryProvider);
      // Check existence up front, before texting a code — the converse of the login screen's
      // check. Without this, signing up with a number that already has an account silently logs
      // that existing user in instead of creating anything, which is confusing: they came here
      // to create a new account.
      final result = await repo.phoneExists(normalized);
      if (result.exists) {
        setState(() => _error = _accountExistsError);
        return;
      }
      final sendResult = await repo.sendOtp(normalized, channel: _otpChannel);
      setState(() {
        _consentedLegal = legal;
        _phoneNumber = normalized;
        _exists = false;
        _reqId = sendResult.reqId;
        _step = 'otp';
      });
      startResendCountdown();
      _fetchDevOtp(normalized);
    } on ApiException catch (e) {
      setState(() => _error = e.message);
      if (mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    } finally {
      if (mounted) setState(() => _sendingOtp = false);
    }
  }

  Future<void> _resend() async {
    if (!canResend) return;
    setState(() => _sendingOtp = true);
    try {
      await ref.read(authRepositoryProvider).resendOtp(_phoneNumber, reqId: _reqId, channel: _otpChannel);
      startResendCountdown();
      _fetchDevOtp(_phoneNumber);
      if (mounted) showAppToast(context, 'Verification code resent', variant: AppToastVariant.success);
    } on ApiException catch (e) {
      if (mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    } finally {
      if (mounted) setState(() => _sendingOtp = false);
    }
  }

  Future<void> _verify() async {
    setState(() {
      _error = null;
      _verifying = true;
    });
    _authFlow.state = true;
    try {
      final consented = _consentedLegal;
      await ref.read(authControllerProvider.notifier).verifyOtp(
            phoneNumber: _phoneNumber,
            code: _otpController.text.trim(),
            reqId: _reqId,
            legalConsent: consented == null
                ? null
                : LegalConsent(versionIds: consented.versionIds, accountType: ref.read(selectedRoleProvider)),
          );
      if (_exists == false) {
        final accountType = ref.read(selectedRoleProvider);
        await ref.read(authRepositoryProvider).completePhoneSignup(accountType: accountType);
        // completePhoneSignup() applies the chosen accountType server-side, but the AuthState
        // this app already holds still carries the value from the OTP-verify response a moment
        // ago (always the schema default RIDER for a brand-new account) — refresh it now so
        // app_router.dart's `isPartner` check (and everything gated on it: Home, bottom nav,
        // /sos/:id) is correct from the very first frame, instead of showing the Rider
        // experience until the next restart/re-login.
        await ref.read(authControllerProvider.notifier).refreshSession();
        // Brand-new account: collect the same profile details the website gathers post-signup
        // (mirrors web's role-based redirect in apps/web/app/(auth)/signup/page.tsx) — rider
        // profile is skippable, partner profile is not. Existing users never reach this branch.
        if (mounted) {
          showAppToast(context, 'Account created successfully', variant: AppToastVariant.success);
          context.go(accountType == 'SERVICE_PROVIDER' ? '/partner-onboarding' : '/onboarding');
        }
        return;
      }
      // This phone number already had an account — verify() just logged them into it.
      // `_sendCode()` already refuses to text a code for an existing number in the normal case
      // (shows "account exists", directs to Login instead), so this is a defensive fallback for
      // the narrow race where the number became existing in the moments between that check and
      // this verify. Mirrors web's identical defensive re-check (signup/page.tsx): never silently
      // let a mismatch between what was picked here and the account's real, just-confirmed
      // `accountType` decide where they land — sign back out and say so explicitly instead of
      // routing them into an account that isn't the type they came here to create.
      final actualAccountType = ref.read(authControllerProvider).user?.accountType;
      final requestedAccountType = ref.read(selectedRoleProvider);
      if (actualAccountType != null && actualAccountType != requestedAccountType) {
        await ref.read(authControllerProvider.notifier).signOut();
        if (mounted) {
          final actualLabel = actualAccountType == 'SERVICE_PROVIDER' ? 'a Service Provider' : 'a Rider';
          setState(() => _error = 'This phone number is already registered as $actualLabel. Please log in instead.');
          showAppToast(context, _error!, variant: AppToastVariant.error);
        }
        return;
      }
      if (mounted) {
        showAppToast(context, 'Logged in successfully', variant: AppToastVariant.success);
        context.go('/');
      }
    } on ApiException catch (e) {
      if (e.isLegalConsentError) {
        // The terms were updated while they were signing up: show the new versions and ask for
        // consent again. The account was not created.
        ref.invalidate(currentLegalDocumentsProvider);
        setState(() {
          _legalAccepted = false;
          _consentedLegal = null;
          _step = 'phone';
          _otpController.clear();
          _reqId = null;
        });
      }
      setState(() => _error = e.message);
      if (mounted) showAppToast(context, e.message, variant: AppToastVariant.error);
    } finally {
      _authFlow.state = false;
      if (mounted) setState(() => _verifying = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final selectedRole = ref.watch(selectedRoleProvider);
    final legalAsync = ref.watch(currentLegalDocumentsProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Create account'),
        actions: [
          TextButton(onPressed: () => context.go('/welcome'), child: const Text('Change role')),
        ],
      ),
      bottomNavigationBar: _devOtp != null ? DevOtpBanner(code: _devOtp!) : null,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Center(child: AppLogo(size: 56, glow: true)),
                const SizedBox(height: 18),
                Text(
                  selectedRole == 'SERVICE_PROVIDER' ? 'Create your Service Provider account' : 'Create your rider account',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
                const SizedBox(height: 8),
                Text(
                  selectedRole == 'SERVICE_PROVIDER'
                      ? 'List your bikes, organize rides, and grow your business.'
                      : 'Join the community, book rides, and explore India.',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: Theme.of(context).hintColor),
                ),
                const SizedBox(height: 28),
                Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    color: Theme.of(context).cardColor,
                    borderRadius: BorderRadius.circular(24),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (_step == 'phone') ...[
                        PhoneNumberField(
                          onLocalNumberChanged: (v) => _localNumber = v,
                        ),
                        const SizedBox(height: 6),
                        Text("We'll text you a 6-digit code.", style: Theme.of(context).textTheme.bodySmall),
                        const SizedBox(height: 10),
                        OtpChannelToggle(
                          value: _otpChannel,
                          onChanged: (c) => setState(() => _otpChannel = c),
                          enabled: !_sendingOtp,
                        ),
                        const SizedBox(height: 12),
                        legalAsync.when(
                          data: (legal) => LegalConsentCheckbox(
                            documents: legal.documents,
                            checked: _legalAccepted,
                            enabled: !_sendingOtp,
                            onChanged: (v) => setState(() {
                              _legalAccepted = v;
                              if (v && _error == legalConsentRequiredMessage) _error = null;
                            }),
                          ),
                          loading: () => const Padding(
                            padding: EdgeInsets.symmetric(vertical: 8),
                            child: LinearProgressIndicator(),
                          ),
                          error: (_, __) => Row(
                            children: [
                              Expanded(
                                child: Text(
                                  "Couldn't load the Terms & Conditions.",
                                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                                ),
                              ),
                              TextButton(
                                onPressed: () => ref.invalidate(currentLegalDocumentsProvider),
                                child: const Text('Retry'),
                              ),
                            ],
                          ),
                        ),
                        if (_error == _accountExistsError)
                          Padding(
                            padding: const EdgeInsets.only(top: 12),
                            child: Text(
                              'An account already exists for this number.',
                              style: TextStyle(color: Theme.of(context).colorScheme.error),
                            ),
                          )
                        else if (_error != null) ...[
                          const SizedBox(height: 12),
                          Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                        ],
                        const SizedBox(height: 16),
                        if (_error == _accountExistsError) ...[
                          OutlinedButton(onPressed: () => context.go('/login'), child: const Text('Log in instead')),
                          const SizedBox(height: 12),
                        ],
                        ElevatedButton(
                          onPressed: _sendingOtp ? null : _sendCode,
                          child: _sendingOtp ? const _Spinner() : const Text('Send code'),
                        ),
                      ],
                      if (_step == 'otp') ...[
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                          decoration: BoxDecoration(
                            border: Border.all(color: Theme.of(context).dividerColor),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(_phoneNumber),
                              TextButton(
                                onPressed: () => setState(() {
                                  _step = 'phone';
                                  _otpController.clear();
                                  _error = null;
                                  _devOtp = null;
                                  _reqId = null;
                                }),
                                child: const Text('Change'),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 12),
                        OtpChannelToggle(
                          value: _otpChannel,
                          onChanged: (c) => setState(() => _otpChannel = c),
                          enabled: !_sendingOtp,
                        ),
                        const SizedBox(height: 4),
                        TextField(
                          controller: _otpController,
                          keyboardType: TextInputType.number,
                          autofillHints: const [AutofillHints.oneTimeCode],
                          decoration: const InputDecoration(labelText: 'Verification code', hintText: '6-digit code'),
                          onSubmitted: (_) => _verify(),
                        ),
                        Align(
                          alignment: Alignment.centerRight,
                          child: TextButton(
                            onPressed: (_sendingOtp || !canResend) ? null : _resend,
                            child: Text(canResend ? 'Resend code' : 'Resend code in ${resendRemaining}s'),
                          ),
                        ),
                        const SizedBox(height: 4),
                        if (_error != null) ...[
                          Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                          const SizedBox(height: 8),
                        ],
                        ElevatedButton(
                          onPressed: _verifying ? null : _verify,
                          child: _verifying ? const _Spinner() : const Text('Verify'),
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 20),
                Center(
                  child: TextButton(
                    onPressed: () => context.go('/login'),
                    child: const Text('Already have an account? Log in'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Spinner extends StatelessWidget {
  const _Spinner();

  @override
  Widget build(BuildContext context) {
    return const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white));
  }
}
