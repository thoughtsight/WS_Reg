package com.wsregister.utils

import android.content.Context
import android.content.SharedPreferences
import android.provider.Settings
import com.google.gson.Gson
import com.wsregister.data.model.AppConfig
import com.wsregister.data.model.JcItem
import com.wsregister.data.model.JcStatus
import com.wsregister.data.model.UserSession
import java.util.Locale

object SessionManager {

    private const val PREF_NAME = "ws_session"
    private val gson = Gson()

    private fun prefs(ctx: Context): SharedPreferences =
        ctx.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)

    fun saveSession(ctx: Context, session: UserSession) {
        prefs(ctx).edit().putString("session", gson.toJson(session)).apply()
    }

    fun getSession(ctx: Context): UserSession? {
        val json = prefs(ctx).getString("session", null) ?: return null
        return try { gson.fromJson(json, UserSession::class.java) } catch (e: Exception) { null }
    }

    fun clearSession(ctx: Context) {
        prefs(ctx).edit().remove("session").apply()
    }

    fun isLoggedIn(ctx: Context): Boolean = getSession(ctx) != null

    fun getDeviceId(ctx: Context): String =
        Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ANDROID_ID) ?: "unknown"


}

// ── Validators ────────────────────────────────────────────────

object Validators {

    fun isValidMobile(mobile: String): Boolean =
        mobile.length == 10 && mobile.all { it.isDigit() }

    fun isValidVehicleReg(reg: String): Boolean {
        val len = reg.length
        return (len == 9 || len == 10 || len == 17) && reg.all { it.isLetterOrDigit() }
    }
}

// ── Extensions ────────────────────────────────────────────────

fun String.toTitleCase(): String =
    split(" ").joinToString(" ") { it.lowercase().replaceFirstChar { c -> c.uppercase() } }

fun Double.toCurrency(): String {
    val fmt = java.text.NumberFormat.getCurrencyInstance(Locale("en", "IN"))
    fmt.maximumFractionDigits = 0
    return fmt.format(this)
}

fun String.isApproved() = this == "APPROVED"
fun String.isClosed()   = this == "CLOSED" || this == JcStatus.JC_CLOSED

fun String.isAdvisor() = this.uppercase() == "ADVISOR"
fun String.isAdmin() = this.uppercase() == "ADMIN"
fun String.isFloor() = this.uppercase() == "FLOOR_SUPERVISOR"
fun String.canOverride() = isAdmin() || isFloor()
fun String.canDoFinalInspection() = isAdmin() || isFloor()

fun canEditSection1(role: String, jc: JcItem): Boolean {
    if (role.isAdvisor()) return false
    return (role.isFloor() || role.isAdmin()) && jc.jcStatus == JcStatus.INTAKE_OPEN
}

fun canEditSection2(role: String, jc: JcItem): Boolean {
    if (role.isAdvisor()) return false
    return (role.isFloor() || role.isAdmin()) && jc.jcStatus == JcStatus.JC_OPEN
}

fun canFillSection2(role: String, jc: JcItem, myName: String): Boolean {
    if (jc.jcStatus == JcStatus.JC_CLOSED) return false
    return role.isFloor() || role.isAdmin() ||
        (role.isAdvisor() && jc.advisorName == myName && !jc.section2Locked)
}

fun isoUtcNow(): String {
    val df = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", java.util.Locale.US)
    df.timeZone = java.util.TimeZone.getTimeZone("UTC")
    return df.format(java.util.Date())
}
