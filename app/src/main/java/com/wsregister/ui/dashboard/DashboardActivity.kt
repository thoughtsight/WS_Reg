package com.wsregister.ui.dashboard

import android.content.Intent
import android.os.Bundle
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.wsregister.R
import com.wsregister.data.api.WsRepository
import com.wsregister.data.model.JcStatus
import com.wsregister.data.model.JcSummary
import com.wsregister.data.model.UserSession
import com.wsregister.databinding.ActivityDashboardBinding
import com.wsregister.ui.auth.AuthActivity
import com.wsregister.ui.intake.IntakeActivity
import com.wsregister.ui.jc.JcDetailActivity
import com.wsregister.ui.report.ReportDashboardActivity
import com.wsregister.ui.supervisor.SupervisorActivity
import com.wsregister.ui.jc.JcFormActivity
import com.wsregister.utils.DateFilterController
import com.wsregister.utils.SessionManager
import com.wsregister.utils.isAdmin
import com.wsregister.utils.isFloor
import com.wsregister.utils.canDoFinalInspection
import com.wsregister.utils.setupDateFilter
import kotlinx.coroutines.launch

class DashboardActivity : AppCompatActivity() {

    private lateinit var binding: ActivityDashboardBinding

    private val repo = WsRepository()
    private var allJcList = listOf<JcSummary>()
    private var isCardView = true
    private lateinit var cardAdapter: JcCardAdapter
    private lateinit var tableAdapter: JcTableAdapter

    private lateinit var dateFilter: DateFilterController
    private var selectedStatus = "ALL"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityDashboardBinding.inflate(layoutInflater)
        setContentView(binding.root)

        val session = SessionManager.getSession(this) ?: run { logout(); return }

        setSupportActionBar(binding.toolbar)
        supportActionBar?.title = session.displayClientTitle(resources.getString(R.string.app_name))
        supportActionBar?.subtitle = "${session.userName} · ${session.role}"

        dateFilter = setupDateFilter(binding.dateFilterContainer) { loadJcList() }

        setupAdapters()
        setupFilters()
        setupFab()
        setupViewToggle()

        loadJcList()
    }

    private fun setupAdapters() {
        cardAdapter = JcCardAdapter { jc -> openDetail(jc) }
        tableAdapter = JcTableAdapter { jc -> openDetail(jc) }

        binding.rvCards.layoutManager = LinearLayoutManager(this)
        binding.rvCards.adapter = cardAdapter
        binding.rvTableInner.adapter = tableAdapter
    }

    private fun setupFilters() {
        val statuses = listOf("ALL", JcStatus.INTAKE_OPEN, JcStatus.JC_OPEN, JcStatus.JC_CLOSED)
        val adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, statuses)
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        binding.spinnerStatus.adapter = adapter
        binding.spinnerStatus.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, v: View?, pos: Int, id: Long) {
                selectedStatus = statuses[pos]
                loadJcList()
            }

            override fun onNothingSelected(parent: AdapterView<*>?) {}
        }

        binding.btnRefresh.setOnClickListener { loadJcList() }
        binding.swipeRefresh.setOnRefreshListener { loadJcList() }
    }

    private fun setupFab() {
        binding.fabNewJc.setOnClickListener {
            startActivity(Intent(this, JcFormActivity::class.java))
        }
    }

    private fun setupViewToggle() {
        binding.btnToggleView.setOnClickListener {
            isCardView = !isCardView
            binding.rvCards.visibility = if (isCardView) View.VISIBLE else View.GONE
            binding.rvTable.visibility = if (isCardView) View.GONE else View.VISIBLE
            binding.btnToggleView.setIconResource(
                if (isCardView) R.drawable.ic_table else R.drawable.ic_cards
            )
        }
    }

    private fun loadJcList() {
        val session = SessionManager.getSession(this) ?: return
        val sheetId = session.config.sheetId
        val sheetName = session.config.sheetName

        if (sheetId.isNullOrEmpty() || sheetName.isNullOrEmpty()) {
            Toast.makeText(this, "Configuration missing. Please login again.", Toast.LENGTH_LONG).show()
            logout()
            return
        }
        binding.progressBar.visibility = View.VISIBLE
        binding.tvEmpty.visibility = View.GONE

        lifecycleScope.launch {
            val result = repo.getJCList(
                sheetId = sheetId,
                sheetName = sheetName,
                advisorName = session.userName,
                role = session.role,
                filterDate = dateFilter.filterYmd,
                filterStatus = selectedStatus,
                deviceId = session.deviceId
            )
            binding.progressBar.visibility = View.GONE
            binding.swipeRefresh.isRefreshing = false

            result.onSuccess { response ->
                if (response.success) {
                    allJcList = response.jcList
                    updateUI(allJcList)
                    updateStats(allJcList)
                } else {
                    showError(response.message ?: "Failed to load")
                }
            }
            result.onFailure { showError("Network error: ${it.message}") }
        }
    }

    private fun updateUI(list: List<JcSummary>) {
        if (list.isEmpty()) {
            binding.tvEmpty.visibility = View.VISIBLE
            binding.rvCards.visibility = View.GONE
            binding.rvTable.visibility = View.GONE
        } else {
            binding.tvEmpty.visibility = View.GONE
            if (isCardView) {
                binding.rvCards.visibility = View.VISIBLE
                binding.rvTable.visibility = View.GONE
            } else {
                binding.rvCards.visibility = View.GONE
                binding.rvTable.visibility = View.VISIBLE
            }
            cardAdapter.submitList(list)
            tableAdapter.submitList(list)
        }
    }

    private fun updateStats(list: List<JcSummary>) {
        val total = list.size
        val open = list.count {
            it.jcStatus == JcStatus.INTAKE_OPEN ||
                it.jcStatus == JcStatus.JC_OPEN ||
                it.jcStatus == "OPEN"
        }
        val closed = list.count {
            it.jcStatus == JcStatus.JC_CLOSED ||
                it.jcStatus == "CLOSED"
        }
        val pending = list.count {
            it.pendingReason.isNotEmpty() &&
                it.jcStatus != JcStatus.JC_CLOSED &&
                it.jcStatus != "CLOSED"
        }

        binding.tvStatTotal.text = total.toString()
        binding.tvStatOpen.text = open.toString()
        binding.tvStatClosed.text = closed.toString()
        binding.tvStatPending.text = pending.toString()
    }

    private fun openDetail(jc: JcSummary) {
        val intent = Intent(this, JcDetailActivity::class.java)
        intent.putExtra("jc_summary", jc)
        startActivity(intent)
    }

    private fun showError(msg: String) {
        Toast.makeText(this, msg, Toast.LENGTH_LONG).show()
    }

    private fun logout() {
        SessionManager.clearSession(this)
        startActivity(Intent(this, AuthActivity::class.java))
        finish()
    }

    override fun onCreateOptionsMenu(menu: Menu): Boolean {
        menuInflater.inflate(R.menu.dashboard_menu, menu)
        val session = SessionManager.getSession(this)
        if (session != null) {
            menu.findItem(R.id.action_final_inspection)?.isVisible =
                session.role.canDoFinalInspection()
        }
        return true
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        return when (item.itemId) {
            R.id.action_reports -> {
                startActivity(Intent(this, ReportDashboardActivity::class.java))
                true
            }
            R.id.action_final_inspection -> {
                startActivity(Intent(this, SupervisorActivity::class.java))
                true
            }
            R.id.action_intake -> {
                startActivity(Intent(this, IntakeActivity::class.java))
                true
            }
            R.id.action_logout -> {
                logout()
                true
            }
            else -> super.onOptionsItemSelected(item)
        }
    }

    override fun onResume() {
        super.onResume()
        loadJcList()
    }
}

private fun UserSession.displayClientTitle(fallback: String): String {
    val name = (config.clientName ?: "").trim()
    if (name.isNotEmpty() && !name.equals("null", ignoreCase = true)) return name
    val code = clientCode.trim()
    if (code.isNotEmpty()) return code
    return fallback
}
