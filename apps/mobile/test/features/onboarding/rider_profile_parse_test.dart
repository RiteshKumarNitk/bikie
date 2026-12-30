import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/features/onboarding/data/rider_profile_model.dart';

/// The exact `profile` shape `GET /api/rider-profile` returns (captured from a local server):
/// unset fields come back as `null` and each emergency contact carries an extra `id`. Rider
/// Details prefills from this, so a parse failure would silently show a blank form.
void main() {
  test('parses the server rider profile, including nulls and contact ids', () {
    final json = <String, dynamic>{
      'drivingLicenceNumber': null,
      'drivingLicenceExpiry': null,
      'addressLine': '12 MG Road',
      'area': 'Indiranagar',
      'district': 'Bengaluru',
      'pincode': '560038',
      'country': 'India',
      'fatherName': 'Ravi',
      'motherName': null,
      'dateOfBirth': '1995-04-10T00:00:00.000Z',
      'gender': 'Female',
      'bloodGroup': 'O+',
      'medicalHistory': null,
      'allergies': null,
      'vehicleType': 'Scooter',
      'vehicleBrand': 'Honda',
      'vehicleModel': 'Activa 6G',
      'vehicleRegistrationNumber': null,
      'governmentIdType': null,
      'governmentIdNumber': null,
      'riderFrequency': 'WEEKLY',
      'ridingClubType': 'CLUB_MEMBER',
      'clubName': 'Bangalore Bikers',
      'emergencyContacts': [
        {'id': 'c1', 'name': 'Ravi', 'phone': '9876543210', 'email': null, 'relation': 'Father'},
      ],
    };
    final profile = RiderProfileInput.fromJson(json);
    expect(profile.addressLine, '12 MG Road');
    expect(profile.clubName, 'Bangalore Bikers');
    expect(profile.emergencyContacts.single.phone, '9876543210');
  });
}
