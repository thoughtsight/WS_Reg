package com.wsregister.data.model

import android.os.Parcelable
import kotlinx.parcelize.Parcelize

// ── Auth ─────────────────────────────────────────────────────

data class AuthRequest(
    val action: String = "authUser",   // ✅ ADD THIS
    val appCode: String,
    val deviceId: String,
    val name: String,                 // ✅ CHANGE userName → name
    val mobile: String
)

data class AuthResponse(
    val success: Boolean,
    val status: String? = null,
    val role: String? = null,
    val advisorName: String? = null,
    val clientCode: String? = null,
    val config: AppConfig? = null,
    val message: String? = null
)

data class AppConfig(
    val clientCode: String,
    val sheetId: String,
    val sheetName: String,
    val location: String,
    val clientName: String,
    val prefix: String,
    val dmsPrefix: String
)

// ── Session ───────────────────────────────────────────────────

data class UserSession(
    val deviceId: String,
    val userName: String,
    val mobile: String,
    val role: String,        // ADMIN | FLOOR_SUPERVISOR | ADVISOR
    val clientCode: String,
    val config: AppConfig
)

// ── Dropdowns ─────────────────────────────────────────────────

data class AddonOption(
    val addonId: String,
    val category: String,
    val addonName: String,
    val displayOrder: Int,
    val isActive: Boolean
)

data class DropdownsResponse(
    val success: Boolean,
    val serviceTypes: List<String> = emptyList(),
    val modelNames: List<String> = emptyList(),
    val vasOptions: List<String> = emptyList(),
    val technicians: List<String> = emptyList(),
    val specialNotes: List<String> = emptyList(),
    val pendingReasons: List<String> = emptyList(),
    val floorSupervisors: List<String> = emptyList(),
    val addons: List<AddonOption> = emptyList(),
    val message: String? = null
)

// ── Job Card status (exact strings) ───────────────────────────

object JcStatus {
    const val INTAKE_OPEN = "INTAKE_OPEN"
    const val JC_OPEN = "JC_OPEN"
    const val JC_CLOSED = "JC_CLOSED"
    const val BILLED = "BILLED"
    const val PARTIAL_PAID = "PARTIAL_PAID"
    const val PAID = "PAID"
    const val PAYMENT_RECEIVED = "PAYMENT_RECEIVED"
    const val GATE_PASS = "GATE_PASS"
    const val DELIVERED = "DELIVERED"
    const val DELIVERED_UNPAID = "DELIVERED_UNPAID"
    const val IN_PROGRESS = "IN_PROGRESS"
    const val READY = "READY"
    const val CANCELLED = "CANCELLED"

    /** Statuses eligible for cancellation */
    val CANCELLABLE = setOf(
        INTAKE_OPEN, JC_OPEN, JC_CLOSED, IN_PROGRESS, READY,
        "INTAKE", "JOB_CARD_CREATED", "OPEN", "CLOSED", "NEW"
    )
}

// ── Job Card (detail + parcel for screens) ────────────────────

@Parcelize
data class JcItem(
    val jcNo: String = "",
    val partyName: String = "",
    val mobile: String = "",
    val vehicleReg: String = "",
    val serviceType: String = "",
    val modelName: String = "",
    val plateColor: String = "",
    val addons: String? = null,
    val estimate: Double = 0.0,
    val complaint: String = "",
    val advisorName: String = "",
    val advisorMobile: String = "",
    val clientCode: String = "",
    val prefix: String = "",
    val dmsJcNo: String = "",
    val technician: String = "",
    val jcDate: String = "",
    val floorSupervisor: String = "",
    val addlEstimate: Double = 0.0,
    val addlEstNotes: String = "",
    val totalEstimate: Double = 0.0,
    val pendingReason: String = "",
    val finalInspection: String = "",
    val finalInspectionAt: String = "",
    val finalInspectionBy: String = "",
    val jcStatus: String = JcStatus.INTAKE_OPEN,
    val section1Locked: Boolean = false,
    val section2Locked: Boolean = false,
    val section3Locked: Boolean = false,
    val section2LockedAt: String = "",
    val section2LockedBy: String = "",
    val lastOverriddenBy: String = "",
    val lastOverriddenAt: String = "",
    val createdAt: String = ""
) : Parcelable

/** Legacy name used across UI code */
typealias JcDetail = JcItem

@Parcelize
data class JcSummary(
    val jcNo: String,
    val partyName: String,
    val mobile: String,
    val vehicleReg: String,
    val serviceType: String,
    val modelName: String,
    val estimate: Double,
    val totalEstimate: Double,
    val jcStatus: String,
    val finalInspection: String,
    val advisorName: String,
    val pendingReason: String,
    val createdAt: String,
    val dmsJcNo: String,
    val technician: String,
    val section2Locked: Boolean,
    val section3Locked: Boolean
) : Parcelable

// ── API Requests ──────────────────────────────────────────────

data class SaveJcRequest(
    val action: String = "saveJC",
    val sheetId: String,
    val sheetName: String,
    val jcData: Map<String, Any>
)

data class UpdateJcRequest(
    val action: String = "updateJC",
    val sheetId: String,
    val sheetName: String,
    val jcNo: String,
    val section: Int,
    val updates: Map<String, Any>,
    val deviceId: String
)

data class GetJcListRequest(
    val action: String = "getJCList",
    val sheetId: String,
    val sheetName: String,
    val advisorName: String,
    val role: String,
    val filterDate: String? = null,
    val filterStatus: String? = null,
    val deviceId: String
)

data class OverrideJcRequest(
    val action: String = "overrideJC",
    val sheetId: String,
    val sheetName: String,
    val jcNo: String,
    val updates: Map<String, Any>,
    val overriddenBy: String,
    val role: String,
    val deviceId: String
)

data class GenericResponse(
    val success: Boolean,
    val message: String? = null,
    val jcNo: String? = null
)

data class JcListResponse(
    val success: Boolean,
    val jcList: List<JcSummary> = emptyList(),
    val message: String? = null
)

data class JcDetailResponse(
    val success: Boolean,
    val jc: JcItem? = null,
    val message: String? = null
)

// ── Dashboard ─────────────────────────────────────────────────

data class DashboardResponse(
    val success: Boolean,
    val message: String? = null,
    val meta: DashboardMeta? = null,
    val cashier: CashierSection? = null,
    val edp: EdpSection? = null
)

data class DashboardMeta(
    val clientName: String = "",
    val fromDate: String = "",
    val toDate: String = "",
    val generatedAt: String = "",
    val userEmail: String = "",
    val role: String = ""
)

data class CashierSection(
    val collections: CollectionsData? = null,
    val matrix: MatrixData? = null,
    val unpaid: UnpaidData? = null
)

data class CollectionsData(
    val totalAmount: Double = 0.0,
    val totalReceipts: Int = 0,
    val byMOP: Map<String, MopEntry> = emptyMap(),
    val byCategory: Map<String, MopEntry> = emptyMap()
)

data class MopEntry(
    val amount: Double = 0.0,
    val count: Int = 0
)

data class MatrixData(
    val rows: List<MatrixRow> = emptyList(),
    val columnTotals: MatrixTotals? = null
)

data class MatrixRow(
    val mop: String = "",
    val Service: Double = 0.0,
    val OTC: Double = 0.0,
    val Claim: Double = 0.0,
    val total: Double = 0.0
)

data class MatrixTotals(
    val Service: Double = 0.0,
    val OTC: Double = 0.0,
    val Claim: Double = 0.0,
    val grandTotal: Double = 0.0
)

data class UnpaidData(
    val count: Int = 0,
    val totalOutstanding: Double = 0.0,
    val list: List<UnpaidItem> = emptyList()
)

data class UnpaidItem(
    val jcNo: String = "",
    val customer: String = "",
    val vehicleReg: String = "",
    val invoiceAmount: Double = 0.0,
    val collectedAmount: Double = 0.0,
    val balance: Double = 0.0,
    val gatePassDate: String = "",
    val daysOutstanding: Int = 0
)

data class EdpSection(
    val serviceSummary: List<ServiceSummaryItem> = emptyList(),
    val advisorSummary: List<AdvisorSummaryItem> = emptyList(),
    val dailyTrend: List<DailyTrendItem> = emptyList(),
    val dayClose: DayCloseData? = null
)

data class ServiceSummaryItem(
    val serviceType: String = "",
    val jcs: Int = 0,
    val billed: Int = 0,
    val gatePass: Int = 0,
    val oil: Double = 0.0,
    val parts: Double = 0.0,
    val labour: Double = 0.0,
    val accessories: Double = 0.0,
    val vas: Double = 0.0,
    val amc: Double = 0.0,
    val tax: Double = 0.0,
    val totalInvoice: Double = 0.0
)

data class AdvisorSummaryItem(
    val advisor: String = "",
    val billed: Int = 0,
    val gatePass: Int = 0,
    val invoiceAmount: Double = 0.0,
    val collectedAmount: Double = 0.0,
    val outstandingAmount: Double = 0.0
)

data class DailyTrendItem(
    val date: String = "",
    val billedAmount: Double = 0.0,
    val collectedAmount: Double = 0.0,
    val jcsBilled: Int = 0
)

data class DayCloseData(
    val billedToday: DayCloseCount? = null,
    val collectedToday: DayCloseAmount? = null,
    val serviceBreakdown: List<ServiceBreakdownItem> = emptyList(),
    val topAdvisor: TopAdvisor? = null,
    val pendingBilling: Int = 0
)

data class DayCloseCount(val count: Int = 0, val amount: Double = 0.0)
data class DayCloseAmount(val amount: Double = 0.0)
data class ServiceBreakdownItem(val type: String = "", val count: Int = 0, val amount: Double = 0.0)
data class TopAdvisor(val name: String = "", val amount: Double = 0.0)

// ── Cancel JC Request ─────────────────────────────────────────

data class CancelJcRequest(
    val action: String = "cancelJobCard",
    val deviceId: String,
    val clientCode: String,
    val jcNo: String,
    val reason: String
)
