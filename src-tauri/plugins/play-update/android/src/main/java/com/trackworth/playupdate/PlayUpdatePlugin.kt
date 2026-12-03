package com.trackworth.playupdate

import android.app.Activity
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.google.android.play.core.appupdate.AppUpdateInfo
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.UpdateAvailability
import java.util.UUID

/**
 * Android updates through Google Play's in-app update API (ADR-0021). `check` asks Play whether a
 * newer version is available to this user; `update` opens Play's own update screen, which
 * downloads, installs and restarts the app. Nothing starts until the user taps Update in the app.
 * Only the app's Rust update code calls these commands.
 */
@TauriPlugin
class PlayUpdatePlugin(private val activity: Activity) : Plugin(activity) {
    private val manager: AppUpdateManager by lazy { AppUpdateManagerFactory.create(activity) }

    private fun canUpdate(info: AppUpdateInfo) =
        info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE &&
            info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)

    @Command
    fun check(invoke: Invoke) {
        manager.appUpdateInfo
            .addOnSuccessListener { info ->
                val result = JSObject()
                val available = canUpdate(info)
                result.put("available", available)
                if (available) result.put("versionCode", info.availableVersionCode())
                invoke.resolve(result)
            }
            // E.g. not installed from Google Play, or Play can't be reached: there's no update to offer.
            .addOnFailureListener { e -> invoke.reject(e.message ?: "Couldn't check for updates", "failed") }
    }

    @Command
    fun update(invoke: Invoke) {
        val owner = activity as? ComponentActivity
            ?: return invoke.reject("The update couldn't start", "failed")
        manager.appUpdateInfo
            .addOnSuccessListener { info ->
                if (!canUpdate(info)) {
                    invoke.reject("There's no update to install", "not-available")
                    return@addOnSuccessListener
                }
                // Registered on demand (not tied to the lifecycle), and removed after one use.
                var launcher: ActivityResultLauncher<IntentSenderRequest>? = null
                launcher = owner.activityResultRegistry.register(
                    "play-update-${UUID.randomUUID()}",
                    ActivityResultContracts.StartIntentSenderForResult(),
                ) { outcome ->
                    launcher?.unregister()
                    when (outcome.resultCode) {
                        // Play installs the update and restarts the app.
                        Activity.RESULT_OK -> invoke.resolve(JSObject())
                        Activity.RESULT_CANCELED -> invoke.reject("The update was cancelled", "cancelled")
                        else -> invoke.reject("The update couldn't be installed", "failed")
                    }
                }
                manager.startUpdateFlowForResult(
                    info,
                    launcher,
                    AppUpdateOptions.defaultOptions(AppUpdateType.IMMEDIATE),
                )
            }
            .addOnFailureListener { e -> invoke.reject(e.message ?: "The update couldn't start", "failed") }
    }
}
