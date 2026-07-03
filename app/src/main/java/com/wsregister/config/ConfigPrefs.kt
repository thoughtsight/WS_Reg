package com.wsregister.config

import android.content.Context

/**
 * Minimal SharedPreferences store for configuration metadata only
 * (ConfigVersion, LastSync) — per roadmap Phase 5. Session data
 * (Token/ClientCode/Role/SheetID) already lives in SessionManager and
 * is intentionally NOT duplicated here.
 */
object ConfigPrefs {
    private const val PREF_NAME = "ws_config_meta"
    private const val KEY_CONFIG_VERSION = "config_version"
    private const val KEY_LAST_SYNC_AT = "last_sync_at"

    private fun prefs(ctx: Context) =
        ctx.applicationContext.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)

    fun saveConfigVersion(ctx: Context, version: String) {
        prefs(ctx).edit()
            .putString(KEY_CONFIG_VERSION, version)
            .putLong(KEY_LAST_SYNC_AT, System.currentTimeMillis())
            .apply()
    }

    fun getConfigVersion(ctx: Context): String? =
        prefs(ctx).getString(KEY_CONFIG_VERSION, null)

    fun getLastSyncAt(ctx: Context): Long =
        prefs(ctx).getLong(KEY_LAST_SYNC_AT, 0L)
}
