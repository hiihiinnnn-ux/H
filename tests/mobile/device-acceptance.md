# Android device acceptance

Use a clean authorized Android emulator or device, the signed standalone APK, an approved synthetic test account and the exact recorded APK signer and backend revision. Isolate evaluation data from operational records.

| Scenario | Observe |
| --- | --- |
| Confirm `apkanalyzer manifest application-id` reports `com.darb.transport`, then install and disconnect any bundler | App opens without Metro or Expo Go and displays Arabic RTL. The language selector switches to English LTR. The `darb://tickets` link opens the Tickets screen in the native app. |
| Passenger signs in, books and confirms | Correct seat, locked fare and QR in the booking record. Sign-out clears the saved ticket. |
| Save a ticket, switch to airplane mode, restart and present the ticket | Saved ticket is available and identified as offline. Reconnect and cancel or revoke through an authorized session. Open the Tickets screen and confirm that a positively revoked ticket is removed. |
| Driver scans the same approved synthetic QR twice | One validated boarding. The second scan returns already boarded. Permission denied entry cannot scan. |
| Try GPS with camera/location permissions denied | Clear permission state, no points posted and settings shortcut works. Grant foreground only, then grant background and confirm the foreground service notification. |
| Interrupt networking on an active trip | Reconnect flushes recent samples to the authorized trip. The passenger sees stale/offline then live again. End the trip, try to reuse the old grant and verify no coordinates are returned. |
| Restart the app during a test trip | Check the resumed share status, then remove permission in device settings and verify sharing stops. |

Run `maestro test tests/mobile/arabic-navigation.yaml` against the installed APK for the navigation smoke. Record device model, Android version, APK digest and exact results for the passenger and driver cases above.
