package com.wsregister.data.api

import com.wsregister.data.model.*
import com.wsregister.config.LoadConfigurationResponse
import com.google.gson.Gson
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.OutputStreamWriter
import java.net.CookieHandler
import java.net.CookieManager
import java.net.CookiePolicy
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.nio.charset.StandardCharsets

object ApiService {

    private val gson = Gson()
    private const val BASE_URL = "https://script.google.com/macros/s/AKfycbw1uD6GYQjeIAC-G-6aTrUDPRt9dYoq-QrW2VzLjdAxSWg3sgeNALVVFVSm5lPkSEEqng/exec"

    init {
        if (CookieHandler.getDefault() == null) {
            CookieHandler.setDefault(
                CookieManager().apply { setCookiePolicy(CookiePolicy.ACCEPT_ALL) }
            )
        }
    }

    private fun drainQuietly(conn: HttpURLConnection) {
        runCatching { conn.errorStream?.bufferedReader(StandardCharsets.UTF_8)?.use { it.readText() } }
        runCatching { conn.inputStream?.bufferedReader(StandardCharsets.UTF_8)?.use { it.readText() } }
    }

    /**
     * Apps Script `/exec` returns **302** to `script.googleusercontent.com`.
     * That URL only allows **GET** (see `Allow: HEAD, GET`). Re-POSTing there → **405**.
     * Browsers follow with **GET**; Google ties the GET to the prior POST so `doPost` still runs.
     */
    suspend fun <T> post(payload: Any, responseClass: Class<T>): Result<T> =
        withContext(Dispatchers.IO) {
            val maxRetries = 3
            var currentAttempt = 0
            var lastException: Exception? = null

            while (currentAttempt < maxRetries) {
                try {
                    val jsonBody = gson.toJson(payload)
                    var url = URL(BASE_URL)
                    var useJsonPost = true
                    var redirects = 0
                    var result: Result<T>? = null

                    while (redirects < 12) {
                        val conn = url.openConnection() as HttpURLConnection
                        conn.instanceFollowRedirects = false
                        conn.connectTimeout = 20000
                        conn.readTimeout = 60000

                        if (useJsonPost) {
                            conn.requestMethod = "POST"
                            conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                            conn.setRequestProperty("Accept", "application/json")
                            conn.doOutput = true
                            OutputStreamWriter(conn.outputStream, StandardCharsets.UTF_8).use { it.write(jsonBody) }
                        } else {
                            conn.requestMethod = "GET"
                            conn.setRequestProperty("Accept", "application/json")
                            conn.doOutput = false
                        }

                        val code = conn.responseCode
                        if (code in 300..399) {
                            drainQuietly(conn)
                            val location = conn.getHeaderField("Location")
                            conn.disconnect()
                            if (location.isNullOrBlank()) {
                                throw java.io.IOException("HTTP $code redirect without Location header")
                            }
                            var next = try {
                                URL(location)
                            } catch (_: Exception) {
                                URL(url, location)
                            }
                            if (!useJsonPost) {
                                val base = next.toString()
                                val enc = URLEncoder.encode(jsonBody, StandardCharsets.UTF_8.name())
                                val sep = if (base.contains("?")) "&" else "?"
                                next = URL(base + sep + "payload=" + enc)
                            }
                            url = next
                            useJsonPost = false
                            redirects++
                            continue
                        }

                        val body = (if (code in 200..299) conn.inputStream else conn.errorStream)
                            ?.bufferedReader(StandardCharsets.UTF_8)
                            ?.use { it.readText() }
                            .orEmpty()
                        conn.disconnect()

                        if (code in 500..599) {
                            throw java.io.IOException("HTTP $code: $body")
                        }
                        if (code !in 200..299) {
                            return@withContext Result.failure(Exception("HTTP $code: $body"))
                        }
                        if (body.isBlank()) {
                            throw java.io.IOException("Empty response (HTTP $code)")
                        }

                        result = Result.success(gson.fromJson(body, responseClass))
                        break
                    }
                    if (result != null) return@withContext result
                    throw java.io.IOException("Too many redirects to Apps Script")
                } catch (e: java.io.IOException) {
                    lastException = e
                    currentAttempt++
                    if (currentAttempt < maxRetries) kotlinx.coroutines.delay(1000L * currentAttempt)
                } catch (e: Exception) {
                    return@withContext Result.failure(e)
                }
            }
            Result.failure(lastException ?: Exception("Network error after retries"))
        }
}

// ── Repository ────────────────────────────────────────────────

class WsRepository {

    suspend fun authenticate(appCode: String, deviceId: String, userName: String, mobile: String): Result<AuthResponse> =
        ApiService.post(
            AuthRequest(
                action = "authUser",   // 🔥 ADD THIS LINE
                appCode = appCode,
                deviceId = deviceId,
                name = userName,
                mobile = mobile
            ),
            AuthResponse::class.java
        )

    suspend fun getDropdowns(sheetId: String, deviceId: String): Result<DropdownsResponse> =
        ApiService.post(
            mapOf("action" to "getDropdowns", "sheetId" to sheetId, "deviceId" to deviceId),
            DropdownsResponse::class.java
        )

    suspend fun saveJC(sheetId: String, sheetName: String, jcData: Map<String, Any>, deviceId: String): Result<GenericResponse> =
        ApiService.post(
            mapOf(
                "action" to "saveJC",
                "sheetId" to sheetId.trim(),
                "sheetName" to sheetName.trim(),
                "jcData" to jcData,
                "deviceId" to deviceId
            ),
            GenericResponse::class.java
        )

    suspend fun updateJC(
        sheetId: String,
        sheetName: String,
        jcNo: String,
        section: Int,
        updates: Map<String, Any>,
        deviceId: String
    ): Result<GenericResponse> =
        ApiService.post(
            mapOf(
                "action" to "updateJC",
                "sheetId" to sheetId.trim(),
                "sheetName" to sheetName.trim(),
                "jcNo" to jcNo,
                "section" to section,
                "updates" to updates,
                "deviceId" to deviceId
            ),
            GenericResponse::class.java
        )

    suspend fun overrideJC(
        sheetId: String,
        sheetName: String,
        jcNo: String,
        updates: Map<String, Any>,
        overriddenBy: String,
        role: String,
        deviceId: String
    ): Result<GenericResponse> =
        ApiService.post(
            mapOf(
                "action" to "overrideJC",
                "sheetId" to sheetId.trim(),
                "sheetName" to sheetName.trim(),
                "jcNo" to jcNo,
                "updates" to updates,
                "overriddenBy" to overriddenBy,
                "role" to role,
                "deviceId" to deviceId
            ),
            GenericResponse::class.java
        )

    suspend fun getJCList(
        sheetId: String,
        sheetName: String,
        advisorName: String,
        role: String,
        filterDate: String? = null,
        filterStatus: String? = null,
        deviceId: String
    ): Result<JcListResponse> =
        ApiService.post(
            GetJcListRequest(
                sheetId = sheetId,
                sheetName = sheetName,
                advisorName = advisorName,
                role = role,
                filterDate = filterDate,
                filterStatus = filterStatus,
                deviceId = deviceId
            ),
            JcListResponse::class.java
        )

    suspend fun getJCDetail(sheetId: String, sheetName: String, jcNo: String, deviceId: String): Result<JcDetailResponse> =
        ApiService.post(
            mapOf("action" to "getJCDetail", "sheetId" to sheetId, "sheetName" to sheetName, "jcNo" to jcNo, "deviceId" to deviceId),
            JcDetailResponse::class.java
        )

    /** First-time Section 2 lock: status JC_OPEN + section2 locked (timestamps set server-side). */
    suspend fun submitSection2(
        sheetId: String,
        sheetName: String,
        jcNo: String,
        updates: Map<String, Any>,
        lockedBy: String,
        deviceId: String
    ): Result<GenericResponse> {
        val merged = updates.toMutableMap()
        merged["jcStatus"] = JcStatus.JC_OPEN
        merged["section2Locked"] = true
        merged["lockedBy"] = lockedBy
        return updateJC(sheetId, sheetName, jcNo, 2, merged, deviceId)
    }

    suspend fun submitFinalInspection(
        sheetId: String,
        sheetName: String,
        jcNo: String,
        inspectionBy: String,
        deviceId: String
    ): Result<GenericResponse> =
        updateJC(
            sheetId,
            sheetName,
            jcNo,
            3,
            mapOf("inspectionBy" to inspectionBy),
            deviceId
        )

    suspend fun getDashboardData(
        deviceId: String,
        fromDate: String,
        toDate: String
    ): Result<DashboardResponse> =
        ApiService.post(
            mapOf(
                "action" to "getDashboardData",
                "deviceId" to deviceId,
                "fromDate" to fromDate,
                "toDate" to toDate
            ),
            DashboardResponse::class.java
        )

    /**
     * Configuration Engine (Milestone 1/3) — best-effort call only.
     * See com.wsregister.config.ConfigSyncManager for the fire-and-forget,
     * non-blocking caller. Never invoked from the login-critical path.
     */
    suspend fun loadConfiguration(deviceId: String): Result<LoadConfigurationResponse> =
        ApiService.post(
            mapOf("action" to "loadConfiguration", "deviceId" to deviceId),
            LoadConfigurationResponse::class.java
        )

    suspend fun cancelJobCard(
        deviceId: String,
        clientCode: String,
        jcNo: String,
        reason: String
    ): Result<GenericResponse> =
        ApiService.post(
            CancelJcRequest(
                deviceId = deviceId,
                clientCode = clientCode,
                jcNo = jcNo,
                reason = reason
            ),
            GenericResponse::class.java
        )
}
