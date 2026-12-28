# Lab Sarthi on a phone

## Install the web app

Open https://app.labsarthi.in and sign in. Open the profile menu and choose **Install Lab Sarthi**. On iPhone, use Safari’s Share menu and choose **Add to Home Screen**. The icon opens the dashboard. An internet connection is required for laboratory work. The service worker stores a public offline screen and three icons. Patient records, API responses, documents and signed-in screens are excluded from its cache.

## Android build and sideload

From the repository root, install the locked npm workspace dependencies. Use JDK 21, Android SDK Platform 36 and Build Tools 36. Set `JAVA_HOME` and `ANDROID_HOME`. The PowerShell release script takes the shared heavy lock, syncs Capacitor and runs both Gradle release tasks with one worker.

```powershell
.\mobile\scripts\build-android.ps1 -Preview
.\mobile\scripts\build-android.ps1
```

The first command builds `mobile/artifacts/Lab-Sarthi-preview.apk` and a matching AAB under the separate package ID `in.labsarthi.app.preview`. Each preview build uses a temporary signing key. Uninstall the previous preview before installing a newly signed preview. Transfer the APK to an Android 8 or newer phone, open it from Files, grant that file manager permission to install this app, then turn that permission off. With USB debugging enabled on your test phone, you can also use `adb install mobile/artifacts/Lab-Sarthi-preview.apk`.

The second command uses `LABSARTHI_STORE_PASSWORD` furnished by the password manager and the upload key at `E:\Claude\secrets\labsarthi\android-keystore.jks`. On the first release it generates that key. Back up the original key and its password separately with restricted access. On subsequent releases confirm the original key is present before running. Outputs are `mobile/artifacts/Lab-Sarthi-release.apk` and `Lab-Sarthi-release.aab`, package ID `in.labsarthi.app`. Use the production AAB for Play App Signing and increment versionCode for updates. [Android app signing](https://developer.android.com/studio/publish/app-signing)

Both wrappers use the live app origin. Deploy the matching web changes before testing scanner, share and profile controls. Use a test lab and synthetic records. Sign in, close and reopen the app, and check that the existing session resumes. Scan a tube on Sample collection. Open a ready report’s Actions menu, choose **Share report PDF** and confirm Android offers document sharing. Cancel without sending. Check external maps and WhatsApp links, offline/reconnect, Android Back on a nested screen, and two Back presses on the dashboard. Sign out and reopen to check that sign-out persists.

## Optional Firebase notifications

Notifications are off by default. Register the production Android ID in the owner’s Firebase project and place its client configuration at `mobile/android/app/google-services.json` before building. A preview needs a matching preview application registration. Enable FCM HTTP v1 and mount the service account credential read-only in the web container. Set `GOOGLE_APPLICATION_CREDENTIALS` to that path, `MOBILE_PUSH_ENABLED=true`, and provide a random `MOBILE_PUSH_JOB_SECRET` of at least 32 characters. Do not commit credentials. Schedule `node scripts/run-mobile-push.mjs` once per minute with the same job secret and HTTPS APP_URL. Apply migration 0023 first.

A signed-in lab owner can opt in or out from the Android profile menu. Report approvals, low-wallet threshold crossings and the day-five trial reminder produce generic notifications. Messages contain no patient details or report links. Device registration is bound to the login session. Test opt-in, delivery of each event, denial, sign-out and revocation using a test project before enabling production notifications.

## iPhone

The PWA can be installed from Safari. The native scaffold is in `mobile/ios/App`. On a Mac with Xcode, run `npx cap sync ios` and `npx cap open ios` from `mobile/`, select the Apple team, configure signing, and verify on a phone before archiving for TestFlight. An Apple Developer account is required for distribution.

## Play listing

**English title:** Lab Sarthi  
**Short description:** Manage laboratory cases, collect samples and share approved reports.  
**Full description:** Lab Sarthi gives pathology lab teams one workspace for patient registration, sample collection, result entry and approved reports. Scan sample tubes, check case progress and share a report PDF from your phone. Access depends on your laboratory role. An active lab account and internet connection are required.

**हिन्दी नाम:** लैब सारथी  
**संक्षिप्त विवरण:** लैब के केस संभालें, सैंपल दर्ज करें और स्वीकृत रिपोर्ट साझा करें।  
**पूरा विवरण:** लैब सारथी पैथोलॉजी लैब की टीम के लिए है। अपने फ़ोन पर मरीज़ का पंजीकरण करें, सैंपल ट्यूब का कोड स्कैन करें, केस की स्थिति देखें और स्वीकृत रिपोर्ट की पीडीएफ साझा करें। उपलब्ध सुविधाएँ लैब में आपकी भूमिका पर निर्भर करती हैं। इंटरनेट और सक्रिय लैब खाते की आवश्यकता है।

Before submitting in Play Console:

- Supply a 512 px store icon, feature graphic, and phone screenshots of the dashboard, sample collection and a synthetic approved report. Check both languages and remove identifiable records, QR report links and real balances.
- Publish the privacy URL https://labsarthi.in/privacy, support contact and the applicable account/data deletion instructions. Provide reviewer access through a dedicated test account containing synthetic data.
- Complete the health apps declaration, audience, ads and content rating questionnaires for the shipped laboratory workflow. Review the medical functionality description and declarations with the owner.
- For Data safety, review transmitted account identifiers, patient identifiers and contact details, health results, uploaded reports, wallet/payment records, and optional notification device tokens. Review each actual destination, processor, purpose, retention/deletion practice, optionality, encryption in transit, and user-selected exports. Recheck analytics, crash reporting and all SDKs in the final signed build.
- Validate current target SDK and testing requirements in the owner’s Play Console, use internal testing first, verify a Play-delivered update on a device, and keep the signing backup before production submission.
