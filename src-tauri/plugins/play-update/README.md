# tauri-plugin-play-update (TrackWorth, Android only)

App updates on Android through Google Play's in-app update API (ADR-0021). `check` asks Play
whether a newer version is available to this user; `update` opens Play's own update screen, which
downloads and installs it and restarts the app. It registers no webview commands;
`src-tauri/src/play_update.rs` calls it from Rust, and only after the user taps Update.

Play can only answer for copies it installed: debug builds put on a phone with `adb` get no update
offers.
