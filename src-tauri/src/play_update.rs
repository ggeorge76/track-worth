//! Android app updates through Google Play's in-app update API (ADR-0021). The desktop app updates
//! itself from GitHub Releases instead (ADR-0007), so on desktop these commands report that Play
//! updates aren't supported and the UI uses the desktop updater.

use serde::ser::{Serialize, SerializeStruct, Serializer};

/// Errors returned to the frontend as `{ code, message }`. Messages are shown to users.
#[derive(Debug, thiserror::Error)]
/// `Cancelled` and `Failed` come only from Play, so they exist only in Android builds (and tests).
pub enum UpdateError {
    #[cfg(any(target_os = "android", test))]
    #[error("The update was cancelled.")]
    Cancelled,
    #[error("There's no update to install right now.")]
    NotAvailable,
    #[cfg(any(target_os = "android", test))]
    #[error("The update couldn't be installed. Please try again later. ({0})")]
    Failed(String),
}

impl UpdateError {
    pub fn code(&self) -> &'static str {
        match self {
            #[cfg(any(target_os = "android", test))]
            Self::Cancelled => "cancelled",
            Self::NotAvailable => "not-available",
            #[cfg(any(target_os = "android", test))]
            Self::Failed(_) => "failed",
        }
    }
}

impl Serialize for UpdateError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut s = serializer.serialize_struct("UpdateError", 2)?;
        s.serialize_field("code", self.code())?;
        s.serialize_field("message", &self.to_string())?;
        s.end()
    }
}

/// What the UI needs: whether Play updates apply here, and the version Play offers, if any.
#[derive(Debug, serde::Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PlayUpdateStatus {
    /// False on desktop (and in debug builds not installed from Play, which Play can't update).
    pub supported: bool,
    /// The version Play can install now, e.g. "0.1.4"; None when up to date.
    pub version: Option<String>,
}

/// Tauri derives Android version codes as major × 1,000,000 + minor × 1,000 + patch, so 1003 is
/// 0.1.3. Shown in the update banner, which Play only describes by code.
#[cfg(any(target_os = "android", test))]
pub fn version_from_code(code: u64) -> String {
    format!(
        "{}.{}.{}",
        code / 1_000_000,
        (code / 1_000) % 1_000,
        code % 1_000
    )
}

#[tauri::command]
pub async fn play_update_check(app: tauri::AppHandle) -> Result<PlayUpdateStatus, UpdateError> {
    #[cfg(target_os = "android")]
    return check(app).await;
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(PlayUpdateStatus {
            supported: false,
            version: None,
        })
    }
}

/// Opens Play's update screen. Play installs the update and restarts the app, so on success this
/// may never return to the UI.
#[tauri::command]
pub async fn play_update_start(app: tauri::AppHandle) -> Result<(), UpdateError> {
    #[cfg(target_os = "android")]
    return start(app).await;
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Err(UpdateError::NotAvailable)
    }
}

#[cfg(target_os = "android")]
async fn check(app: tauri::AppHandle) -> Result<PlayUpdateStatus, UpdateError> {
    use tauri_plugin_play_update::PlayUpdateExt;
    let info = tauri::async_runtime::spawn_blocking(move || app.play_update().check())
        .await
        .map_err(|e| UpdateError::Failed(e.to_string()))?;
    // Play can't answer for copies it didn't install (e.g. debug builds): nothing to offer.
    let Ok(info) = info else {
        return Ok(PlayUpdateStatus {
            supported: false,
            version: None,
        });
    };
    Ok(PlayUpdateStatus {
        supported: true,
        version: info
            .version_code
            .filter(|_| info.available)
            .map(version_from_code),
    })
}

#[cfg(target_os = "android")]
async fn start(app: tauri::AppHandle) -> Result<(), UpdateError> {
    use tauri_plugin_play_update::{PlayUpdateError, PlayUpdateExt};
    tauri::async_runtime::spawn_blocking(move || app.play_update().update())
        .await
        .map_err(|e| UpdateError::Failed(e.to_string()))?
        .map_err(|e| match e {
            PlayUpdateError::Cancelled => UpdateError::Cancelled,
            PlayUpdateError::NotAvailable => UpdateError::NotAvailable,
            PlayUpdateError::Failed(message) => UpdateError::Failed(message),
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn turns_version_codes_back_into_versions() {
        assert_eq!(version_from_code(1003), "0.1.3");
        assert_eq!(version_from_code(1000), "0.1.0");
        assert_eq!(version_from_code(2_010_045), "2.10.45");
    }

    #[test]
    fn errors_serialize_with_a_code() {
        let json = serde_json::to_value(UpdateError::Cancelled).unwrap();
        assert_eq!(json["code"], "cancelled");
        let failed = serde_json::to_value(UpdateError::Failed("x".into())).unwrap();
        assert_eq!(failed["code"], "failed");
        assert!(failed["message"].as_str().unwrap().contains("try again"));
        assert_eq!(UpdateError::NotAvailable.code(), "not-available");
    }
}
