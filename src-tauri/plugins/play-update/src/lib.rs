//! Android updates through Google Play's in-app update API (ADR-0021). Play knows whether a newer
//! version is available to this user and installs it with its own screen. Only the app's Rust
//! update code calls this; the webview has no access to it.

use serde::{Deserialize, Serialize};
use tauri::{
    plugin::{Builder, PluginHandle, TauriPlugin},
    Manager, Runtime,
};

/// What Play reports: whether an update can be installed now, and its version code.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayUpdateInfo {
    pub available: bool,
    #[serde(default)]
    pub version_code: Option<u64>,
}

#[derive(Serialize)]
struct NoArgs {}

#[derive(Deserialize)]
struct Done {}

/// Why an update didn't happen.
#[derive(Debug)]
pub enum PlayUpdateError {
    /// The user backed out of Play's update screen.
    Cancelled,
    /// No update can be installed (anymore).
    NotAvailable,
    /// Anything else (not installed from Play, Play unreachable, install failed).
    Failed(String),
}

pub struct PlayUpdate<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> PlayUpdate<R> {
    /// Asks Play whether an update is available. Blocks: call off the async runtime.
    pub fn check(&self) -> Result<PlayUpdateInfo, String> {
        self.0
            .run_mobile_plugin::<PlayUpdateInfo>("check", NoArgs {})
            .map_err(|e| e.to_string())
    }

    /// Opens Play's update screen; Play installs the update and restarts the app. Blocks until the
    /// user finishes or backs out: call off the async runtime.
    pub fn update(&self) -> Result<(), PlayUpdateError> {
        self.0
            .run_mobile_plugin::<Done>("update", NoArgs {})
            .map(|_| ())
            .map_err(|e| match e {
                tauri::plugin::mobile::PluginInvokeError::InvokeRejected(rejected) => {
                    match rejected.code.as_deref() {
                        Some("cancelled") => PlayUpdateError::Cancelled,
                        Some("not-available") => PlayUpdateError::NotAvailable,
                        _ => PlayUpdateError::Failed(rejected.message.unwrap_or_default()),
                    }
                }
                other => PlayUpdateError::Failed(other.to_string()),
            })
    }
}

pub trait PlayUpdateExt<R: Runtime> {
    fn play_update(&self) -> &PlayUpdate<R>;
}

impl<R: Runtime, T: Manager<R>> PlayUpdateExt<R> for T {
    fn play_update(&self) -> &PlayUpdate<R> {
        self.state::<PlayUpdate<R>>().inner()
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("play-update")
        .setup(|app, api| {
            // Only built for Android (see the app's Cargo.toml).
            let handle =
                api.register_android_plugin("com.trackworth.playupdate", "PlayUpdatePlugin")?;
            app.manage(PlayUpdate(handle));
            Ok(())
        })
        .build()
}
