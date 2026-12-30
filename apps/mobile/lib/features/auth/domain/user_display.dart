/// Phone-OTP accounts are created server-side with a placeholder `phone-<digits>@bikie.local`
/// email (`tempEmailForPhone` in `@bikie/auth`) that is never meant to be shown. Returns null for
/// that placeholder (or an empty email) so the Profile header hides it.
String? displayableEmail(String email) {
  final trimmed = email.trim();
  if (trimmed.isEmpty || trimmed.toLowerCase().endsWith('@bikie.local')) return null;
  return trimmed;
}

/// Phone-OTP accounts start with `name` set to the raw phone number until onboarding sets a real
/// one. True only for a name worth showing as the person's name.
bool hasRealName(String name) {
  final trimmed = name.trim();
  if (trimmed.isEmpty) return false;
  return !RegExp(r'^[+\d\s()-]+$').hasMatch(trimmed);
}

/// The 10-digit national part of an Indian mobile number however it's stored (`+919876543210`,
/// `919876543210`, `09876543210`, `9876543210`), or null when it isn't one. Used to prefill
/// forms that ask for a 10-digit mobile with the account's own login number.
String? nationalMobileNumber(String? phone) {
  if (phone == null) return null;
  var digits = phone.replaceAll(RegExp(r'[^0-9]'), '');
  if (digits.length == 12 && digits.startsWith('91')) digits = digits.substring(2);
  if (digits.length == 11 && digits.startsWith('0')) digits = digits.substring(1);
  return RegExp(r'^[6-9][0-9]{9}$').hasMatch(digits) ? digits : null;
}
