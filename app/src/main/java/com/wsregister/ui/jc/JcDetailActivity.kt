package com.wsregister.ui.jc

import android.os.Bundle
import android.view.Menu
import android.view.MenuItem
import android.view.View
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.wsregister.R
import com.wsregister.config.ConfigEngine
import com.wsregister.config.ConfigScreens
import com.wsregister.data.api.WsRepository
import com.wsregister.data.model.JcItem
import com.wsregister.data.model.JcStatus
import com.wsregister.data.model.JcSummary
import com.wsregister.data.model.UserSession
import com.wsregister.databinding.ActivityJcDetailBinding
import com.wsregister.ui.intake.IntakeDetailActivity
import com.wsregister.ui.supervisor.SupervisorActivity
import com.wsregister.utils.SessionManager
import com.wsregister.utils.AddonResolver
import com.wsregister.utils.canDoFinalInspection
import com.wsregister.utils.canEditSection1
import com.wsregister.utils.canEditSection2
import com.wsregister.utils.isAdmin
import com.wsregister.utils.isFloor
import com.wsregister.utils.toCurrency
import kotlinx.coroutines.launch

class JcDetailActivity : AppCompatActivity() {

    private lateinit var binding: ActivityJcDetailBinding
    private val repo = WsRepository()
    private var jcDetail: JcItem? = null
    private var jcSummary: JcSummary? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityJcDetailBinding.inflate(layoutInflater)
        setContentView(binding.root)

        SessionManager.getSession(this) ?: run { finish(); return }

        jcSummary = intent.getParcelableExtra("jc_summary")

        setSupportActionBar(binding.toolbar)
        supportActionBar?.setDisplayHomeAsUpEnabled(true)
        supportActionBar?.title = "JC Details"

        loadDetail()
    }

    private fun loadDetail() {
        val session = SessionManager.getSession(this) ?: return
        binding.progressBar.visibility = View.VISIBLE

        lifecycleScope.launch {
            val result = repo.getJCDetail(
                session.config.sheetId,
                session.config.sheetName,
                jcSummary?.jcNo ?: "",
                session.deviceId
            )
            binding.progressBar.visibility = View.GONE

            result.onSuccess { response ->
                if (response.success && response.jc != null) {
                    jcDetail = response.jc
                    renderDetail(response.jc!!, session)
                } else {
                    Toast.makeText(this@JcDetailActivity, response.message ?: "Failed to load", Toast.LENGTH_LONG).show()
                }
            }
            result.onFailure {
                Toast.makeText(this@JcDetailActivity, "Network error: ${it.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun renderDetail(jc: JcItem, session: UserSession) {
        val closed = jc.jcStatus == JcStatus.JC_CLOSED || jc.jcStatus == "CLOSED"
        with(binding) {
            tvClosedBanner.visibility = if (closed) View.VISIBLE else View.GONE

            tvJcNo.text          = jc.jcNo
            tvJcStatus.text      = jc.jcStatus
            tvJcStatus.setTextColor(
                resources.getColor(
                    when {
                        closed -> android.R.color.holo_green_dark
                        jc.jcStatus == JcStatus.JC_OPEN -> android.R.color.holo_blue_dark
                        else -> android.R.color.holo_orange_dark
                    },
                    null
                )
            )

            // Section 1
            tvPartyName.text     = jc.partyName
            tvMobile.text        = jc.mobile
            tvVehicleReg.text    = jc.vehicleReg
            tvServiceType.text   = jc.serviceType
            tvModelName.text     = jc.modelName
            tvEstimate.text      = jc.estimate.toCurrency()
            tvAdvisor.text       = "${jc.advisorName} · ${jc.advisorMobile}"
            tvCreatedAt.text     = jc.createdAt
            tvAddons.text        = AddonResolver.resolveNames(jc.addons)

            // Section 2
            tvDmsJcNo.text       = jc.dmsJcNo.ifEmpty { "—" }
            tvTechnician.text    = jc.technician.ifEmpty { "—" }
            tvJcDate.text        = jc.jcDate.ifEmpty { "—" }
            tvFloorSup.text      = jc.floorSupervisor.ifEmpty { "—" }
            tvAddlEstimate.text  = jc.addlEstimate.toCurrency()
            tvAddlNotes.text     = jc.addlEstNotes.ifEmpty { "—" }
            tvTotalEstimate.text = jc.totalEstimate.toCurrency()
            tvPendingReason.text = jc.pendingReason.ifEmpty { "None" }

            // Section 3
            tvFinalInspection.text   = if (jc.finalInspection == "OK") "✓ OK" else "Pending"
            tvFinalInspectionBy.text = jc.finalInspectionBy.ifEmpty { "—" }
            tvFinalInspectionAt.text = jc.finalInspectionAt.ifEmpty { "—" }

            // Override info
            if (jc.lastOverriddenBy.isNotEmpty()) {
                cardOverrideInfo.visibility = View.VISIBLE
                tvOverriddenBy.text = "Last edited by Admin: ${jc.lastOverriddenBy} at ${jc.lastOverriddenAt}"
            } else {
                cardOverrideInfo.visibility = View.GONE
            }

            // Lock status indicators
            tvS1Lock.text = if (jc.section1Locked) "🔒 Locked" else "Unlocked"
            tvS2Lock.text = if (jc.section2Locked) "🔒 Locked" else "Open"
            tvS3Lock.text = if (closed) "🔒 Closed" else "Open"

            val canInsp = session.role.canDoFinalInspection() && jc.jcStatus == JcStatus.JC_OPEN && !closed
            btnPerformInspection.visibility = if (canInsp) View.VISIBLE else View.GONE
            btnPerformInspection.setOnClickListener { showFinalInspectionDialog(jc) }

            applyRoleButtons(jc, session)
        }
        
        applyConfigEngineVisibility(session)
        invalidateOptionsMenu()
    }

    private fun applyConfigEngineVisibility(session: com.wsregister.data.model.UserSession) {
        val role = session.role
        lifecycleScope.launch {
            runCatching {
                // Section 1
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvPartyName", binding.tvPartyName)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvMobile", binding.tvMobile)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvVehicleReg", binding.tvVehicleReg)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvServiceType", binding.tvServiceType)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvModelName", binding.tvModelName)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvEstimate", binding.tvEstimate)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvAddons", binding.tvAddons)

                // Section 2
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvDmsJcNo", binding.tvDmsJcNo)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvTechnician", binding.tvTechnician)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvJcDate", binding.tvJcDate)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvFloorSup", binding.tvFloorSup)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvAddlEstimate", binding.tvAddlEstimate)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvAddlNotes", binding.tvAddlNotes)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvTotalEstimate", binding.tvTotalEstimate)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvPendingReason", binding.tvPendingReason)

                // Section 3
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvFinalInspection", binding.tvFinalInspection)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvFinalInspectionBy", binding.tvFinalInspectionBy)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "tvFinalInspectionAt", binding.tvFinalInspectionAt)
                ConfigEngine.applyRules(this@JcDetailActivity, CONFIG_SCREEN, role, "btnPerformInspection", binding.btnPerformInspection)

            }.onFailure { e ->
                android.util.Log.w("JcDetailActivity", "ConfigEngine.applyRules failed: ${e.message}")
            }
        }
    }

    private fun applyRoleButtons(jc: JcItem, session: UserSession) {
        val closed = jc.jcStatus == JcStatus.JC_CLOSED || jc.jcStatus == "CLOSED"
        binding.btnAdminOverride.visibility = View.GONE
        binding.btnAdminOverride.setOnClickListener(null)
        if (closed) return

        val role = session.role
        if (role.isAdmin() || role.isFloor()) {
            binding.btnAdminOverride.visibility = View.VISIBLE
            binding.btnAdminOverride.text = if (role.isAdmin()) "✏ Admin Override" else "✏ Floor Override"
            binding.btnAdminOverride.setOnClickListener { showAdminOverrideDialog(session) }
        }
    }

    private fun showAdminOverrideDialog(session: UserSession) {
        val jc = jcDetail ?: return

        val view = layoutInflater.inflate(R.layout.dialog_admin_override, null)
        val dialog = AlertDialog.Builder(this)
            .setTitle("Admin Override — ${jc.jcNo}")
            .setView(view)
            .setPositiveButton("Save Changes") { _, _ ->
                val updates = collectOverrideUpdates(view, jc)
                submitOverride(updates, session)
            }
            .setNegativeButton("Cancel", null)
            .create()

        prefillOverrideDialog(view, jc)
        dialog.show()
    }

    private fun prefillOverrideDialog(view: View, jc: JcItem) {
        view.findViewById<android.widget.EditText>(R.id.etOvPartyName)?.setText(jc.partyName)
        view.findViewById<android.widget.EditText>(R.id.etOvMobile)?.setText(jc.mobile)
        view.findViewById<android.widget.EditText>(R.id.etOvVehicle)?.setText(jc.vehicleReg)
        view.findViewById<android.widget.EditText>(R.id.etOvEstimate)?.setText(jc.estimate.toString())
        view.findViewById<android.widget.EditText>(R.id.etOvAddlEstimate)?.setText(jc.addlEstimate.toString())
        view.findViewById<android.widget.EditText>(R.id.etOvAddlNotes)?.setText(jc.addlEstNotes)
        view.findViewById<android.widget.EditText>(R.id.etOvPendingReason)?.setText(jc.pendingReason)
    }

    private fun collectOverrideUpdates(view: View, jc: JcItem): Map<String, Any> {
        val partyName    = view.findViewById<android.widget.EditText>(R.id.etOvPartyName)?.text.toString()
        val mobile       = view.findViewById<android.widget.EditText>(R.id.etOvMobile)?.text.toString()
        val vehicle      = view.findViewById<android.widget.EditText>(R.id.etOvVehicle)?.text.toString()
        val estimate     = view.findViewById<android.widget.EditText>(R.id.etOvEstimate)?.text.toString().toDoubleOrNull() ?: jc.estimate
        val addlEstimate = view.findViewById<android.widget.EditText>(R.id.etOvAddlEstimate)?.text.toString().toDoubleOrNull() ?: jc.addlEstimate
        val addlNotes    = view.findViewById<android.widget.EditText>(R.id.etOvAddlNotes)?.text.toString()
        val pendingReason = view.findViewById<android.widget.EditText>(R.id.etOvPendingReason)?.text.toString()

        return mapOf(
            "partyName"     to partyName,
            "mobile"        to mobile,
            "vehicleReg"    to vehicle,
            "estimate"      to estimate,
            "addlEstimate"  to addlEstimate,
            "addlEstNotes"  to addlNotes,
            "totalEstimate" to (estimate + addlEstimate),
            "pendingReason" to pendingReason
        )
    }

    private fun submitOverride(updates: Map<String, Any>, session: UserSession) {
        val jc = jcDetail ?: return

        binding.progressBar.visibility = View.VISIBLE
        lifecycleScope.launch {
            val result = repo.overrideJC(
                session.config.sheetId,
                session.config.sheetName,
                jc.jcNo,
                updates,
                session.userName,
                session.role,
                session.deviceId
            )
            binding.progressBar.visibility = View.GONE

            result.onSuccess { response ->
                if (response.success) {
                    Toast.makeText(this@JcDetailActivity, "✓ Override saved successfully", Toast.LENGTH_SHORT).show()
                    loadDetail()
                } else {
                    Toast.makeText(this@JcDetailActivity, response.message ?: "Override failed", Toast.LENGTH_LONG).show()
                }
            }
            result.onFailure {
                Toast.makeText(this@JcDetailActivity, "Network error: ${it.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    override fun onCreateOptionsMenu(menu: Menu): Boolean {
        menuInflater.inflate(R.menu.jc_detail_menu, menu)
        val jc = jcDetail
        val session = SessionManager.getSession(this)
        
        if (jc != null && session != null) {
            menu.findItem(R.id.action_edit_section1)?.isVisible = canEditSection1(session.role, jc)
            menu.findItem(R.id.action_edit_section2)?.isVisible = canEditSection2(session.role, jc)
            menu.findItem(R.id.action_final_inspection)?.isVisible = session.role.canDoFinalInspection() && jc.jcStatus == JcStatus.JC_OPEN
            menu.findItem(R.id.action_supervisor_activity)?.isVisible = session.role.isFloor() || session.role.isAdmin()
        }
        
        return true
    }

    override fun onOptionsItemSelected(item: MenuItem): Boolean {
        val jc = jcDetail ?: return super.onOptionsItemSelected(item)
        return when (item.itemId) {
            R.id.action_edit_section1 -> {
                startActivity(
                    android.content.Intent(this, JcFormActivity::class.java)
                        .putExtra(JcFormActivity.EXTRA_JC_NO, jc.jcNo)
                )
                true
            }
            R.id.action_edit_section2 -> {
                startActivity(
                    android.content.Intent(this, IntakeDetailActivity::class.java)
                        .putExtra(IntakeDetailActivity.EXTRA_JC_NO, jc.jcNo)
                )
                true
            }
            R.id.action_final_inspection -> {
                showFinalInspectionDialog(jc)
                true
            }
            R.id.action_supervisor_activity -> {
                startActivity(android.content.Intent(this, SupervisorActivity::class.java))
                true
            }
            else -> super.onOptionsItemSelected(item)
        }
    }

    private fun showFinalInspectionDialog(jc: JcItem) {
        val session = SessionManager.getSession(this) ?: return
        
        AlertDialog.Builder(this)
            .setTitle("Final Inspection")
            .setMessage("Are you sure you want to mark JC ${jc.jcNo} as final inspected? This will close the job card.")
            .setPositiveButton("CONFIRM") { _, _ ->
                lifecycleScope.launch {
                    binding.progressBar.visibility = View.VISIBLE
                    val result = repo.submitFinalInspection(
                        session.config.sheetId,
                        session.config.sheetName,
                        jc.jcNo,
                        session.userName,
                        session.deviceId
                    )
                    binding.progressBar.visibility = View.GONE
                    result.onSuccess { response ->
                        if (response.success) {
                            Toast.makeText(this@JcDetailActivity, "Final inspection completed for JC ${jc.jcNo}", Toast.LENGTH_SHORT).show()
                            loadDetail()
                        } else {
                            Toast.makeText(this@JcDetailActivity, response.message ?: "Failed", Toast.LENGTH_LONG).show()
                        }
                    }
                    result.onFailure {
                        Toast.makeText(this@JcDetailActivity, "Network error: ${it.message}", Toast.LENGTH_LONG).show()
                    }
                }
            }
            .setNegativeButton("CANCEL", null)
            .show()
    }

    override fun onSupportNavigateUp(): Boolean {
        onBackPressedDispatcher.onBackPressed()
        return true
    }

    companion object {
        const val EXTRA_JC_NO = "jc_no"
        private val CONFIG_SCREEN = ConfigScreens.FINAL_INSPECTION
    }
}
