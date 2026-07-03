package com.wsregister.ui.report

import android.app.DatePickerDialog
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.MenuItem
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.recyclerview.widget.LinearLayoutManager
import com.wsregister.data.model.*
import com.wsregister.databinding.ActivityReportDashboardBinding
import com.wsregister.utils.SessionManager
import com.wsregister.utils.isAdmin
import com.wsregister.utils.isFloor
import com.wsregister.utils.toCurrency
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.*

class ReportDashboardActivity : AppCompatActivity() {

    private lateinit var binding: ActivityReportDashboardBinding
    private lateinit var viewModel: ReportDashboardViewModel

    private var fromDate = ""
    private var toDate = ""
    private val ymdFmt = SimpleDateFormat("yyyy-MM-dd", Locale.getDefault())
    private val displayFmt = SimpleDateFormat("dd-MMM-yyyy", Locale.getDefault())

    private var deviceId = ""
    private var clientCode = ""
    private var userRole = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityReportDashboardBinding.inflate(layoutInflater)
        setContentView(binding.root)

        val session = SessionManager.getSession(this) ?: run { finish(); return }
        viewModel = ViewModelProvider(this)[ReportDashboardViewModel::class.java]

        deviceId = session.deviceId
        clientCode = session.clientCode
        userRole = session.role

        setupToolbar(session)
        setupDateDefaults()
        setupDatePickers()
        setupRefresh()
        setupSectionToggles()
        observeUiState()
        observeCancelState()

        loadDashboard()
    }

    // ── Toolbar ────────────────────────────────────────────────

    private fun setupToolbar(session: UserSession) {
        setSupportActionBar(binding.toolbar)
        supportActionBar?.title = "\uD83D\uDCCA Reports"
        supportActionBar?.subtitle = "${session.config.clientName} · ${session.role}"
        supportActionBar?.setDisplayHomeAsUpEnabled(true)
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        if (item.itemId == android.R.id.home) { finish(); return true }
        return super.onOptionsItemSelected(item)
    }

    // ── Date Handling ──────────────────────────────────────────

    private fun setupDateDefaults() {
        val today = ymdFmt.format(Date())
        fromDate = today
        toDate = today
        updateDateButtons()
    }

    private fun updateDateButtons() {
        binding.btnFromDate.text = "From: ${formatDisplay(fromDate)}"
        binding.btnToDate.text = "To: ${formatDisplay(toDate)}"
    }

    private fun formatDisplay(ymd: String): String = try {
        displayFmt.format(ymdFmt.parse(ymd)!!)
    } catch (_: Exception) { ymd }

    private fun setupDatePickers() {
        binding.btnFromDate.setOnClickListener {
            showDatePicker(fromDate) { fromDate = it; updateDateButtons(); loadDashboard() }
        }
        binding.btnToDate.setOnClickListener {
            showDatePicker(toDate) { toDate = it; updateDateButtons(); loadDashboard() }
        }
    }

    private fun showDatePicker(current: String, onPicked: (String) -> Unit) {
        val cal = Calendar.getInstance()
        try { ymdFmt.parse(current)?.let { cal.time = it } } catch (_: Exception) {}
        DatePickerDialog(this, { _, y, m, d ->
            cal.set(y, m, d)
            onPicked(ymdFmt.format(cal.time))
        }, cal.get(Calendar.YEAR), cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH)).show()
    }

    private fun setupRefresh() {
        binding.btnRefreshDash.setOnClickListener { loadDashboard(forceRefresh = true) }
    }

    // ── Section Toggles ────────────────────────────────────────

    private fun setupSectionToggles() {
        wireToggle(binding.headerCollections, binding.bodyCollections, binding.tvCollToggle)
        wireToggle(binding.headerUnpaid, binding.bodyUnpaid, binding.tvUnpaidToggle)
        wireToggle(binding.headerServiceSummary, binding.bodyServiceSummary, binding.tvSvcToggle)
        wireToggle(binding.headerAdvisorSummary, binding.bodyAdvisorSummary, binding.tvAdvToggle)
        wireToggle(binding.headerDailyTrend, binding.bodyDailyTrend, binding.tvTrendToggle)
    }

    private fun wireToggle(header: View, body: View, indicator: TextView) {
        header.setOnClickListener {
            val visible = body.visibility == View.VISIBLE
            body.visibility = if (visible) View.GONE else View.VISIBLE
            indicator.text = if (visible) "▶" else "▼"
        }
    }

    // ── Data Loading ───────────────────────────────────────────

    private fun loadDashboard(forceRefresh: Boolean = false) {
        viewModel.loadDashboard(deviceId, fromDate, toDate, forceRefresh)
    }

    // ── Observe StateFlow ──────────────────────────────────────

    private fun observeUiState() {
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                viewModel.uiState.collect { state ->
                    when (state) {
                        is DashboardUiState.Idle -> {}
                        is DashboardUiState.Loading -> showLoading()
                        is DashboardUiState.Success -> showData(state.data)
                        is DashboardUiState.Error -> showError(state.message)
                    }
                }
            }
        }
    }

    private fun observeCancelState() {
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                viewModel.cancelState.collect { state ->
                    when (state) {
                        is CancelJcState.Idle -> {}
                        is CancelJcState.Loading ->
                            Toast.makeText(this@ReportDashboardActivity, "Cancelling…", Toast.LENGTH_SHORT).show()
                        is CancelJcState.Success -> {
                            Toast.makeText(this@ReportDashboardActivity, state.message, Toast.LENGTH_SHORT).show()
                            viewModel.resetCancelState()
                            loadDashboard(forceRefresh = true)
                        }
                        is CancelJcState.Error -> {
                            Toast.makeText(this@ReportDashboardActivity, state.message, Toast.LENGTH_LONG).show()
                            viewModel.resetCancelState()
                        }
                    }
                }
            }
        }
    }

    // ── UI State Handlers ──────────────────────────────────────

    private fun showLoading() {
        binding.progressBar.visibility = View.VISIBLE
        binding.tvError.visibility = View.GONE
        hideAllSections()
    }

    private fun showError(msg: String) {
        binding.progressBar.visibility = View.GONE
        binding.tvError.visibility = View.VISIBLE
        binding.tvError.text = msg
        hideAllSections()
    }

    private fun hideAllSections() {
        binding.cardCollections.visibility = View.GONE
        binding.cardUnpaid.visibility = View.GONE
        binding.cardServiceSummary.visibility = View.GONE
        binding.cardAdvisorSummary.visibility = View.GONE
        binding.cardDailyTrend.visibility = View.GONE
    }

    private fun showData(data: DashboardResponse) {
        binding.progressBar.visibility = View.GONE
        binding.tvError.visibility = View.GONE

        val role = data.meta?.role ?: userRole

        populateCollections(data.cashier?.collections, role)
        populateUnpaid(data.cashier?.unpaid, role)
        populateServiceSummary(data.edp?.serviceSummary)
        populateAdvisorSummary(data.edp?.advisorSummary)
        populateDailyTrend(data.edp?.dailyTrend)
    }

    // ── Section 1: Collections ─────────────────────────────────

    private fun populateCollections(coll: CollectionsData?, role: String) {
        if (coll == null || role.isFloor()) { binding.cardCollections.visibility = View.GONE; return }
        binding.cardCollections.visibility = View.VISIBLE

        binding.tvCollTotal.text = "${coll.totalAmount.toCurrency()} (${coll.totalReceipts} receipts)"

        binding.layoutByMOP.removeAllViews()
        coll.byMOP.forEach { (mop, entry) ->
            addKvRow(binding.layoutByMOP, mop, "${entry.amount.toCurrency()} (${entry.count})")
        }

        binding.layoutByCategory.removeAllViews()
        coll.byCategory.forEach { (cat, entry) ->
            addKvRow(binding.layoutByCategory, cat, "${entry.amount.toCurrency()} (${entry.count})")
        }
    }

    private fun addKvRow(container: LinearLayout, key: String, value: String) {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(2), 0, dp(2))
        }
        row.addView(TextView(this).apply {
            text = key; textSize = 13f
            setTextColor(Color.parseColor("#333333"))
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
        })
        row.addView(TextView(this).apply {
            text = value; textSize = 13f
            setTextColor(Color.parseColor("#1B5E20"))
            setTypeface(null, Typeface.BOLD)
        })
        container.addView(row)
    }

    // ── Section 2: Unpaid ──────────────────────────────────────

    private fun populateUnpaid(unpaid: UnpaidData?, role: String) {
        if (unpaid == null || unpaid.list.isEmpty()) {
            binding.cardUnpaid.visibility = View.GONE; return
        }
        binding.cardUnpaid.visibility = View.VISIBLE
        binding.tvUnpaidSummary.text =
            "${unpaid.count} unpaid · ${unpaid.totalOutstanding.toCurrency()} outstanding"

        val adapter = UnpaidAdapter(role.isAdmin()) { item -> showCancelDialog(item.jcNo) }
        binding.rvUnpaid.layoutManager = LinearLayoutManager(this)
        binding.rvUnpaid.adapter = adapter
        adapter.submitList(unpaid.list)
    }

    // ── Section 3: EDP Service Summary ─────────────────────────

    private fun populateServiceSummary(items: List<ServiceSummaryItem>?) {
        if (items.isNullOrEmpty()) { binding.cardServiceSummary.visibility = View.GONE; return }
        binding.cardServiceSummary.visibility = View.VISIBLE
        binding.tableServiceSummary.removeAllViews()

        addTableRow(binding.tableServiceSummary,
            listOf("Type", "JCs", "Billed", "GP", "Invoice"), true)
        items.forEach {
            addTableRow(binding.tableServiceSummary, listOf(
                it.serviceType, it.jcs.toString(), it.billed.toString(),
                it.gatePass.toString(), it.totalInvoice.toCurrency()
            ))
        }
    }

    // ── Section 4: Advisor Summary ─────────────────────────────

    private fun populateAdvisorSummary(items: List<AdvisorSummaryItem>?) {
        if (items.isNullOrEmpty()) { binding.cardAdvisorSummary.visibility = View.GONE; return }
        binding.cardAdvisorSummary.visibility = View.VISIBLE
        binding.tableAdvisorSummary.removeAllViews()

        addTableRow(binding.tableAdvisorSummary,
            listOf("Advisor", "Billed", "GP", "Invoice", "Collected", "Due"), true)
        items.forEach {
            addTableRow(binding.tableAdvisorSummary, listOf(
                it.advisor, it.billed.toString(), it.gatePass.toString(),
                it.invoiceAmount.toCurrency(), it.collectedAmount.toCurrency(),
                it.outstandingAmount.toCurrency()
            ))
        }
    }

    // ── Section 5: Daily Trend ─────────────────────────────────

    private fun populateDailyTrend(items: List<DailyTrendItem>?) {
        if (items.isNullOrEmpty()) { binding.cardDailyTrend.visibility = View.GONE; return }
        binding.cardDailyTrend.visibility = View.VISIBLE
        binding.tableDailyTrend.removeAllViews()

        addTableRow(binding.tableDailyTrend,
            listOf("Date", "Billed", "Collected", "JCs"), true)
        items.forEach {
            addTableRow(binding.tableDailyTrend, listOf(
                it.date, it.billedAmount.toCurrency(),
                it.collectedAmount.toCurrency(), it.jcsBilled.toString()
            ))
        }
    }

    // ── Table Row Helper ───────────────────────────────────────

    private fun addTableRow(
        container: LinearLayout, values: List<String>, isHeader: Boolean = false
    ) {
        val row = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, dp(4), 0, dp(4))
            if (isHeader) {
                setBackgroundColor(Color.parseColor("#E8EAF6"))
            } else {
                val bg = if (container.childCount % 2 == 0) "#F8F9FA" else "#FFFFFF"
                setBackgroundColor(Color.parseColor(bg))
            }
        }

        val cellWidth = dp(if (values.size > 5) 72 else 80)
        values.forEach { value ->
            row.addView(TextView(this).apply {
                text = value; textSize = if (isHeader) 12f else 11f
                setTextColor(Color.parseColor(if (isHeader) "#1A237E" else "#444444"))
                if (isHeader) setTypeface(null, Typeface.BOLD)
                setPadding(dp(6), dp(2), dp(6), dp(2))
                minWidth = cellWidth
            })
        }
        container.addView(row)
    }

    // ── Cancel JC Dialog ───────────────────────────────────────

    private fun showCancelDialog(jcNo: String) {
        val dialogView = layoutInflater.inflate(
            com.wsregister.R.layout.dialog_cancel_jc, null
        )
        dialogView.findViewById<TextView>(com.wsregister.R.id.tvCancelJcNo).text =
            "JC: $jcNo"

        val etReason = dialogView.findViewById<com.google.android.material.textfield.TextInputEditText>(
            com.wsregister.R.id.etCancelReason
        )

        AlertDialog.Builder(this)
            .setView(dialogView)
            .setPositiveButton("Cancel JC") { dialog, _ ->
                val reason = etReason.text?.toString()?.trim().orEmpty()
                if (reason.isEmpty()) {
                    Toast.makeText(this, "Reason is mandatory", Toast.LENGTH_SHORT).show()
                    return@setPositiveButton
                }
                viewModel.cancelJobCard(deviceId, clientCode, jcNo, reason)
                dialog.dismiss()
            }
            .setNegativeButton("Back", null)
            .show()
    }

    // ── Util ───────────────────────────────────────────────────

    private fun dp(v: Int): Int =
        (v * resources.displayMetrics.density + 0.5f).toInt()
}
