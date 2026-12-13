import 'package:flutter_test/flutter_test.dart';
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
}
