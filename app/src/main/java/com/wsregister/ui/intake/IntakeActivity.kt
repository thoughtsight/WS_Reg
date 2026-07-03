package com.wsregister.ui.intake

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import androidx.recyclerview.widget.LinearLayoutManager
import com.wsregister.data.api.WsRepository
import com.wsregister.data.model.JcStatus
import com.wsregister.databinding.ActivityIntakeBinding
import com.wsregister.ui.jc.JcDetailActivity
import com.wsregister.utils.DateFilterController
import com.wsregister.utils.SessionManager
import com.wsregister.utils.setupDateFilter
import kotlinx.coroutines.launch

class IntakeActivity : AppCompatActivity() {

    private lateinit var binding: ActivityIntakeBinding
    private lateinit var dateFilter: DateFilterController
    private val repo = WsRepository()
    private var allIntakeChip = false
    private lateinit var adapter: IntakeAdapter

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityIntakeBinding.inflate(layoutInflater)
        setContentView(binding.root)

        SessionManager.getSession(this) ?: run { finish(); return }

        setSupportActionBar(binding.toolbar)
        supportActionBar?.setDisplayHomeAsUpEnabled(true)
        supportActionBar?.title = "Intake Bay"

        dateFilter = setupDateFilter(binding.dateFilterContainer) { reloadList() }

        adapter = IntakeAdapter(
            showAllProvider = { allIntakeChip },
            onCardClick = { jc -> openReadOnly(jc) },
            onFillSection2 = { jc -> openIntakeDetail(jc) }
        )
        binding.rvIntake.layoutManager = LinearLayoutManager(this)
        binding.rvIntake.adapter = adapter

        binding.chipIntakeOpen.setOnClickListener {
            allIntakeChip = false
            binding.chipIntakeOpen.isChecked = true
            binding.chipAllIntake.isChecked = false
            reloadList()
        }
        binding.chipAllIntake.setOnClickListener {
            allIntakeChip = true
            binding.chipAllIntake.isChecked = true
            binding.chipIntakeOpen.isChecked = false
            reloadList()
        }

        binding.swipeRefresh.setOnRefreshListener { reloadList() }
        reloadList()
    }

    private fun filterStatusParam(): String =
        if (allIntakeChip) "${JcStatus.INTAKE_OPEN},${JcStatus.JC_OPEN}" else JcStatus.INTAKE_OPEN

    private fun reloadList() {
        val session = SessionManager.getSession(this) ?: return
        binding.progressBar.visibility = View.VISIBLE
        binding.tvEmpty.visibility = View.GONE
        lifecycleScope.launch {
            val result = repo.getJCList(
                sheetId = session.config.sheetId,
                sheetName = session.config.sheetName,
                advisorName = session.userName,
                role = session.role,
                filterDate = dateFilter.filterYmd,
                filterStatus = filterStatusParam(),
                deviceId = session.deviceId
            )
            binding.progressBar.visibility = View.GONE
            binding.swipeRefresh.isRefreshing = false
            result.onSuccess { response ->
                if (response.success) {
                    val list = response.jcList
                    adapter.submitList(list.toList())
                    binding.tvEmpty.visibility = if (list.isEmpty()) View.VISIBLE else View.GONE
                    binding.rvIntake.visibility = if (list.isEmpty()) View.GONE else View.VISIBLE
                } else {
                    Toast.makeText(this@IntakeActivity, response.message ?: "Failed", Toast.LENGTH_LONG).show()
                }
            }
            result.onFailure {
                Toast.makeText(this@IntakeActivity, "Network error: ${it.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun openReadOnly(jc: com.wsregister.data.model.JcSummary) {
        startActivity(Intent(this, JcDetailActivity::class.java).putExtra("jc_summary", jc))
    }

    private fun openIntakeDetail(jc: com.wsregister.data.model.JcSummary) {
        startActivity(
            Intent(this, IntakeDetailActivity::class.java)
                .putExtra(IntakeDetailActivity.EXTRA_JC_NO, jc.jcNo)
        )
    }

    override fun onSupportNavigateUp(): Boolean {
        onBackPressedDispatcher.onBackPressed()
        return true
    }
}
