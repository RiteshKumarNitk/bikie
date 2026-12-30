import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/auth/domain/user_display.dart' show nationalMobileNumber;
import 'package:mobile/features/profile/presentation/profile_screen.dart';

void main() {
  group('displayableEmail', () {
    test('hides the phone-signup placeholder email', () {
      expect(displayableEmail('phone-919876543210@bikie.local'), isNull);
      expect(displayableEmail('PHONE-91999@BIKIE.LOCAL'), isNull);
      expect(displayableEmail('  '), isNull);
    });

    test('keeps a real email', () {
      expect(displayableEmail('rider@bikie.app'), 'rider@bikie.app');
    });
  });

  group('hasRealName', () {
    test('false for empty or a raw phone number (phone-signup stub)', () {
      expect(hasRealName(''), isFalse);
      expect(hasRealName('+919876543210'), isFalse);
      expect(hasRealName('+91 98765 43210'), isFalse);
    });

    test('true for a real name', () {
      expect(hasRealName('Asha Rao'), isTrue);
      expect(hasRealName('Rider 2'), isTrue);
    });
  });

  group('formatProfilePhone', () {
    test('formats an Indian mobile however it is stored', () {
      expect(formatProfilePhone('+919876543210'), '+91 98765 43210');
      expect(formatProfilePhone('919876543210'), '+91 98765 43210');
      expect(formatProfilePhone('9876543210'), '+91 98765 43210');
    });

    test('leaves anything else as stored', () {
      expect(formatProfilePhone('+44 20 7946 0958'), '+44 20 7946 0958');
    });
  });

  group('nationalMobileNumber', () {
    test('takes the 10 digits from any stored form', () {
      expect(nationalMobileNumber('+919812345678'), '9812345678');
      expect(nationalMobileNumber('919812345678'), '9812345678');
      expect(nationalMobileNumber('09812345678'), '9812345678');
      expect(nationalMobileNumber('98123 45678'), '9812345678');
    });

    test('null for anything that is not an Indian mobile', () {
      expect(nationalMobileNumber(null), isNull);
      expect(nationalMobileNumber('12345'), isNull);
      expect(nationalMobileNumber('+442079460958'), isNull);
    });
  });
}
