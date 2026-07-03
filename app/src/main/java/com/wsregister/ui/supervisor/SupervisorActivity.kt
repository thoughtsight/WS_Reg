package com.wsregister.ui.supervisor

import android.app.DatePickerDialog
import android.os.Bundle
import android.view.View
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.recyclerview.widget.LinearLayoutManager
import com.wsregister.data.api.WsRepository
import com.wsregister.data.model.JcSummary
import com.wsregister.databinding.ActivitySupervisorBinding
import com.wsregister.utils.SessionManager
import com.wsregister.utils.isAdvisor
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

class SupervisorActivity : AppCompatActivity() {

    private lateinit var binding: ActivitySupervisorBinding
    private val repo = WsRepository()
    private lateinit var adapter: SupervisorAdapter
    private var jcList = listOf<JcSummary>()
    private var selectedDate = todayDdMmYyyy()
    private var selectedFilter = "JC_OPEN"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivitySupervisorBinding.inflate(layoutInflater)
        setContentView(binding.root)

        val session = SessionManager.getSession(this) ?: run { finish(); return }

        // Access guard - deny advisors
        if (session.role.isAdvisor()) {
            Toast.makeText(this, "Access denied", Toast.LENGTH_SHORT).show()
            finish()
            return
        }

        setupToolbar()
        setupDateFilter()
        setupFilterChips()
        setupRecyclerView()
        setupSwipeRefresh()

        loadData()
    }

    private fun setupToolbar() {
        setSupportActionBar(binding.toolbar)
        supportActionBar?.setDisplayHomeAsUpEnabled(true)
        supportActionBar?.title = "Final Inspection"
    }

    private fun setupDateFilter() {
        binding.tvSelectedDate.text = selectedDate
        binding.tvSelectedDate.setOnClickListener {
            showDatePicker()
        }

        binding.chipAllDates.setOnClickListener {
            selectedDate = ""
            binding.tvSelectedDate.text = "All Dates"
            loadData()
        }
    }

    private fun setupFilterChips() {
        binding.chipJcOpen.setOnClickListener {
            selectChip(binding.chipJcOpen)
            selectedFilter = "JC_OPEN"
            filterAndDisplayData()
        }

        binding.chipJcClosed.setOnClickListener {
            selectChip(binding.chipJcClosed)
            selectedFilter = "JC_CLOSED"
            filterAndDisplayData()
        }

        binding.chipAll.setOnClickListener {
            selectChip(binding.chipAll)
            selectedFilter = "ALL"
            filterAndDisplayData()
        }
    }

    private fun selectChip(selectedChip: com.google.android.material.chip.Chip) {
        listOf(binding.chipJcOpen, binding.chipJcClosed, binding.chipAll).forEach { chip ->
            chip.isChecked = chip == selectedChip
            if (chip == selectedChip) {
                chip.setChipBackgroundColorResource(android.R.color.holo_blue_dark)
                chip.setTextColor(getColor(android.R.color.white))
            } else {
                chip.setChipBackgroundColorResource(android.R.color.darker_gray)
                chip.setTextColor(getColor(android.R.color.secondary_text_light))
            }
        }
    }

    private fun setupRecyclerView() {
        adapter = SupervisorAdapter { jc ->
            handleFinalInspectionClick(jc)
        }
        binding.recyclerView.layoutManager = LinearLayoutManager(this)
        binding.recyclerView.adapter = adapter
    }

    private fun setupSwipeRefresh() {
        binding.swipeRefresh.setOnRefreshListener {
            loadData()
        }
    }

    private fun showDatePicker() {
        val cal = Calendar.getInstance()
        if (selectedDate.isNotEmpty()) {
            try {
                val sdf = SimpleDateFormat("dd-MMM-yyyy", Locale.getDefault())
                val date = sdf.parse(selectedDate)
                if (date != null) cal.time = date
            } catch (e: Exception) {
                // Use current date if parsing fails
            }
        }

        DatePickerDialog(
            this,
            { _, year, month, day ->
                cal.set(year, month, day)
                selectedDate = SimpleDateFormat("dd-MMM-yyyy", Locale.getDefault()).format(cal.time)
                binding.tvSelectedDate.text = selectedDate
                loadData()
            },
            cal.get(Calendar.YEAR),
            cal.get(Calendar.MONTH),
            cal.get(Calendar.DAY_OF_MONTH)
        ).show()
    }

    private fun loadData() {
        val session = SessionManager.getSession(this) ?: return
        binding.progressBar.visibility = View.VISIBLE
        binding.swipeRefresh.isRefreshing = false

        lifecycleScope.launch {
            try {
                val filterDate = if (selectedDate.isNotEmpty()) {
                    SimpleDateFormat("yyyy-MM-dd", Locale.getDefault()).format(
                        SimpleDateFormat("dd-MMM-yyyy", Locale.getDefault()).parse(selectedDate) ?: Date()
                    )
                } else ""

                val result = repo.getJCList(
                    sheetId = session.config.sheetId,
                    sheetName = session.config.sheetName,
                    advisorName = "", // Supervisor sees all JCs
                    role = session.role,
                    filterDate = filterDate,
                    filterStatus = "JC_OPEN,JC_CLOSED",
                    deviceId = session.deviceId
                )

                binding.progressBar.visibility = View.GONE
                result.onSuccess { response ->
                    if (response.success) {
                        jcList = response.jcList ?: emptyList()
                        filterAndDisplayData()
                    } else {
                        Toast.makeText(this@SupervisorActivity, response.message ?: "Failed to load data", Toast.LENGTH_LONG).show()
                    }
                }
                result.onFailure {
                    binding.progressBar.visibility = View.GONE
                    Toast.makeText(this@SupervisorActivity, "Network error: ${it.message}", Toast.LENGTH_LONG).show()
                }
            } catch (e: Exception) {
                binding.progressBar.visibility = View.GONE
                Toast.makeText(this@SupervisorActivity, "Error loading data", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun filterAndDisplayData() {
        val filteredList = when (selectedFilter) {
            "JC_OPEN" -> jcList.filter { it.jcStatus == "JC_OPEN" }
            "JC_CLOSED" -> jcList.filter { it.jcStatus == "JC_CLOSED" }
            else -> jcList
        }

        adapter.submitList(filteredList)
        
        binding.layoutEmpty.visibility = if (filteredList.isEmpty()) View.VISIBLE else View.GONE
        binding.recyclerView.visibility = if (filteredList.isEmpty()) View.GONE else View.VISIBLE
    }

    private fun handleFinalInspectionClick(jc: JcSummary) {
        if (jc.jcStatus != "JC_OPEN") return

        AlertDialog.Builder(this)
            .setTitle("Confirm Final Inspection")
            .setMessage("Mark Final Inspection complete for JC ${jc.jcNo}?\nThis cannot be undone.")
            .setPositiveButton("CONFIRM") { _, _ ->
                submitFinalInspection(jc)
            }
            .setNegativeButton("CANCEL", null)
            .show()
    }

    private fun submitFinalInspection(jc: JcSummary) {
        val session = SessionManager.getSession(this) ?: return
        binding.progressBar.visibility = View.VISIBLE

        lifecycleScope.launch {
            try {
                val result = repo.submitFinalInspection(
                    sheetId = session.config.sheetId,
                    sheetName = session.config.sheetName,
                    jcNo = jc.jcNo,
                    inspectionBy = session.userName,
                    deviceId = session.deviceId
                )

                binding.progressBar.visibility = View.GONE
                result.onSuccess { response ->
                    if (response.success) {
                        Toast.makeText(this@SupervisorActivity, "JC ${jc.jcNo} closed successfully.", Toast.LENGTH_SHORT).show()
                        loadData()
                    } else {
                        Toast.makeText(this@SupervisorActivity, response.message ?: "Failed to close JC", Toast.LENGTH_LONG).show()
                    }
                }
                result.onFailure {
                    binding.progressBar.visibility = View.GONE
                    Toast.makeText(this@SupervisorActivity, "Network error: ${it.message}", Toast.LENGTH_LONG).show()
                }
            } catch (e: Exception) {
                binding.progressBar.visibility = View.GONE
                Toast.makeText(this@SupervisorActivity, "Error submitting final inspection", Toast.LENGTH_SHORT).show()
            }
        }
    }

    private fun todayDdMmYyyy(): String =
        SimpleDateFormat("dd-MMM-yyyy", Locale.getDefault()).format(Date())

    override fun onSupportNavigateUp(): Boolean {
        onBackPressedDispatcher.onBackPressed()
        return true
    }
}
