# Sena Bhai Android test app

This is a standalone package (`com.shsportsclub.senabhai`) for the existing Sena Bhai site, not the Scoring Heroes app. It opens the production mobile interface over HTTPS. The server continues to supply cricket fixtures and live scores; no third-party key is embedded. Its Internet connection is required, and it does not make bets or grant points on its own.

Build with JDK 17, Android SDK 35 and Gradle 8.9: `gradle -p android :app:assembleDebug`. The workflow checks the allowed in-app origin, verifies the APK signature and package name, and generates a SHA-256 checksum. The APK is a debug-signed sideload test build, not a Play Store release. A future build may require reinstalling if the test signer changes.
