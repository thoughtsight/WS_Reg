package com.wsregister.config

import android.content.Context
import android.util.Log
import com.wsregister.data.api.WsRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Best-effort, fire-and-forget synchronization of Master Sheet
 * configuration into the local Room cache.
 *
 * BACKWARD COMPATIBILITY CONTRACT (Milestone 0 / Milestone 3):
 *   - Login must NEVER wait for this. Callers invoke [syncInBackground]
 *     and continue immediately (e.g. straight into navigateToDashboard()).
 *   - Runs on an application-lifetime CoroutineScope (SupervisorJob),
 *     NOT tied to any Activity's lifecycleScope — so finishing
 *     AuthActivity right after login does not cancel an in-flight sync.
 *   - Any failure (network error, malformed JSON, missing Master Sheet
 *     tabs, Room exception) is caught, logged, and otherwise ignored.
 *     The app continues on legacy/default behavior exactly as if this
 *     class did not exist.
 */
object ConfigSyncManager {

    private const val TAG = "ConfigSync"

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val repo = WsRepository()

    /**
     * Fire-and-forget. Safe to call from the main thread. Never throws,
     * never blocks the caller — returns immediately.
     */
    fun syncInBackground(context: Context, deviceId: String) {
        val appContext = context.applicationContext
        scope.launch {
            runCatching { performSync(appContext, deviceId) }
                .onFailure { e ->
                    Log.w(TAG, "Configuration sync failed (non-fatal, legacy behavior continues): ${e.message}")
                }
        }
    }

    private suspend fun performSync(context: Context, deviceId: String) {
        val result = repo.loadConfiguration(deviceId)

        result.onSuccess { response ->
            if (!response.success) {
                Log.w(TAG, "loadConfiguration reported failure: ${response.message}")
                return@onSuccess
            }
            val dao = ConfigDatabase.getInstance(context).configDao()
            dao.replaceAll(
                fieldMaster = response.fieldMaster.map { it.toEntity() },
                formConfiguration = response.formConfiguration.map { it.toEntity() }
            )
            ConfigPrefs.saveConfigVersion(context, response.configVersion.orEmpty())
            Log.d(TAG, "Configuration synced successfully. version=${response.configVersion}")
        }.onFailure { e ->
            Log.w(TAG, "Configuration sync network error (non-fatal, legacy behavior continues): ${e.message}")
        }
    }
}
