---
# MADR 4.0 — https://adr.github.io/madr/
status: Accepted
date: 2026-12-03
decision-makers: [project owner]
---

# Offer Android updates in the app through Google Play's in-app update API

## Context and Problem Statement

The desktop app checks GitHub Releases every hour and offers new versions; it installs only after
the user confirms (ADR-0007). On Android there's no such offer: Play updates apps in the background
when it gets round to it, which can take days. Meanwhile an older app may refuse to save data a
newer one wrote (ADR-0006), as happened when v0.1.3 introduced data format v5. How should the
Android app offer its updates?

## Decision Drivers

- **Calm and user-confirmed** (SOUL.md, ADR-0007): offer, never force; nothing happens until the
  user taps Update.
- **Play is the only installer** for Play-installed apps (ADR-0009): the app can't and shouldn't
  install packages itself.
- **No new webview access** (AGENTS.md): no new URLs, capabilities or plugin permissions for the UI.
- **Small:** reuse the desktop's banner and hourly check.

## Considered Options

1. **Google Play's in-app update API** (`com.google.android.play:app-update`), immediate flow,
   behind our own small plugin called from Rust; the existing update banner offers it.
2. **A "Get it on Google Play" button** that opens the app's Play Store page; the user taps Update
   there.
3. **Do nothing**: rely on Play's background auto-update.

## Decision Outcome

Chosen option: **1, Google Play's in-app update API**. Play says whether a newer version is
available _to this user_ (including test tracks), and its own screen downloads, installs and
restarts the app, so the experience matches the desktop's "Update and restart". It needs no new
URLs or webview permissions, unlike option 2, which would add the Play Store to the opener's
allow-list.

How it works:

- A plugin in this repo, `src-tauri/plugins/play-update` (Kotlin), with `check` and `update`. It
  registers **no webview commands**; the app's Rust commands `play_update_check` and
  `play_update_start` (`src-tauri/src/play_update.rs`) call it.
- `check` reports an update only when Play allows the **immediate** flow. Play gives a version
  code; Rust turns it back into a version (Tauri's major × 1,000,000 + minor × 1,000 + patch).
- The UI's hourly check (`useAppUpdate`) asks Play on Android and GitHub on desktop
  (`services/update/appUpdater.ts`). The same banner shows "TrackWorth 0.1.4 is available" with
  **Later** / **Update**. Update opens Play's screen; backing out of it just closes it, with no
  error. Play restarts the app when done, so the app doesn't restart itself.
- Copies Play didn't install (debug builds put on a phone with `adb`) get no answer from Play and
  are treated as "no update"; the banner stays hidden.

### Consequences

- Good, because Android users are offered updates as soon as Play has them, the way desktop users
  are, and only install when they choose to.
- Good, because Play does the download, verification and install; the app gains no install
  ability of its own.
- Good, because the webview gets nothing new: no URLs, capabilities or plugin permissions.
- Bad, because it adds a Google Play library (`app-update` 2.1.0) and a third Kotlin plugin to
  maintain, tied to Play: a future store other than Play would need its own path.
- Bad, because it can only be fully tested with a real update on a Play track: unit tests cover the
  UI and the TypeScript and Rust layers, but the Play flow itself is checked by releasing.
- Bad, because the immediate flow covers the app while Play installs. The flexible flow (download
  in the background, install on restart) was left out to keep it small.

### Confirmation

- Tests: the banner on the Play path (no self-restart, a cancel isn't an error), the service
  parsing Rust's answers and errors, the platform choice (Play on Android, GitHub elsewhere), and
  the version-code conversion in Rust.
- After the next release reaches a Play track: a phone on the previous version shows the banner,
  and Update installs it through Play and reopens the app.

## Pros and Cons of the Options

### 1. Play in-app update API (chosen)

- Good, because it's confirmed in the app and installed by Play, matching ADR-0007's flow.
- Bad, because it's a new dependency and plugin.

### 2. Open the Play Store page

- Good, because it's tiny.
- Bad, because the app can't tell whether there _is_ an update, so it would have to offer the button
  blindly or only on errors; and it widens the opener's URL allow-list.

### 3. Do nothing

- Good, because there's nothing to build.
- Bad, because updates arrive whenever Play gets to them, and an out-of-date phone can't save after
  a data-format change until then.

## More Information

- Related: ADR-0006 (refusing newer data), ADR-0007 (desktop updates), ADR-0009 (Android via Tauri
  mobile), ADR-0019 (our Android sign-in plugin, the pattern this plugin follows).
- Google's docs: "Support in-app updates (Kotlin or Java)" on developer.android.com.
- Revisit if updates should download in the background (flexible flow), or if the app is
  distributed outside Play.
