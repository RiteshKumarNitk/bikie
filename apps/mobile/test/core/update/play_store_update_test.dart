import 'package:flutter_test/flutter_test.dart';
import 'package:in_app_update/in_app_update.dart';
import 'package:mobile/core/update/play_store_update.dart';

PlayUpdateAction decide({
  UpdateAvailability availability = UpdateAvailability.updateAvailable,
  InstallStatus installStatus = InstallStatus.unknown,
  bool immediateAllowed = true,
  bool flexibleAllowed = true,
  int priority = 0,
  int? stalenessDays,
}) =>
    decidePlayUpdateAction(
      availability: availability,
      installStatus: installStatus,
      immediateAllowed: immediateAllowed,
      flexibleAllowed: flexibleAllowed,
      priority: priority,
      stalenessDays: stalenessDays,
    );

void main() {
  test('no update → nothing', () {
    expect(decide(availability: UpdateAvailability.updateNotAvailable), PlayUpdateAction.none);
    expect(decide(availability: UpdateAvailability.unknown), PlayUpdateAction.none);
  });

  test('a normal update downloads in the background', () {
    expect(decide(), PlayUpdateAction.flexible);
  });

  test('a high-priority update is full-screen', () {
    expect(decide(priority: 4), PlayUpdateAction.immediate);
    expect(decide(priority: 5), PlayUpdateAction.immediate);
  });

  test('an update ignored for a week becomes full-screen', () {
    expect(decide(stalenessDays: kForceUpdateAfterDays - 1), PlayUpdateAction.flexible);
    expect(decide(stalenessDays: kForceUpdateAfterDays), PlayUpdateAction.immediate);
  });

  test('an already downloaded update just needs a restart', () {
    expect(decide(installStatus: InstallStatus.downloaded), PlayUpdateAction.installDownloaded);
  });

  test('a half-finished full-screen update is resumed', () {
    expect(decide(availability: UpdateAvailability.developerTriggeredUpdateInProgress), PlayUpdateAction.immediate);
  });

  test('falls back to whichever kind Play allows', () {
    expect(decide(priority: 5, immediateAllowed: false), PlayUpdateAction.flexible);
    expect(decide(flexibleAllowed: false), PlayUpdateAction.immediate);
    expect(decide(flexibleAllowed: false, immediateAllowed: false), PlayUpdateAction.none);
  });
}
