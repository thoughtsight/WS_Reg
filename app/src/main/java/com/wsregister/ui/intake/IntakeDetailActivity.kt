package com.wsregister.ui.intake

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.View
import android.widget.ArrayAdapter
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.AppCompatCheckBox
import androidx.lifecycle.lifecycleScope
import com.wsregister.config.ConfigScreens
import com.wsregister.data.api.WsRepository
import com.wsregister.data.model.DropdownsResponse
import com.wsregister.data.model.JcItem
import com.wsregister.data.model.JcStatus
import com.wsregister.databinding.ActivityIntakeDetailBinding
import com.wsregister.utils.AddonResolver
import com.wsregister.utils.SessionManager
import com.wsregister.utils.Validators
import com.wsregister.utils.canDoFinalInspection
import com.wsregister.utils.canEditSection1
import com.wsregister.utils.canEditSection2
import com.wsregister.utils.canFillSection2
import com.wsregister.utils.isoUtcNow
import com.wsregister.utils.toCurrency
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class IntakeDetailActivity : AppCompatActivity() {

    private lateinit var binding: ActivityIntakeDetailBinding
    private val repo = WsRepository()
    private lateinit var jc: JcItem
    private lateinit var jcNo: String
    private var dropdowns: DropdownsResponse? = null
    private val selectedAddonIds = mutableSetOf<String>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityIntakeDetailBinding.inflate(layoutInflater)
        setContentView(binding.root)

        val session = SessionManager.getSession(this) ?: run { finish(); return }
        jcNo = intent.getStringExtra(EXTRA_JC_NO)?.trim().orEmpty()
        if (jcNo.isEmpty()) {
            Toast.makeText(this, "Missing JC", Toast.LENGTH_LONG).show()
            finish()
            return
        }

        setSupportActionBar(binding.toolbar)
        supportActionBar?.setDisplayHomeAsUpEnabled(true)
        supportActionBar?.title = "DMS & Technician"
        supportActionBar?.subtitle = jcNo

        binding.btnSumCall.setOnClickListener {
            val m = binding.tvSumMobile.text.toString().filter { it.isDigit() }
            if (m.length == 10) startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$m")))
        }

        binding.etJcDate.setOnClickListener { pickJcDate() }
        binding.etAddlEstimate.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {}
            override fun afterTextChanged(s: Editable?) {
                recalcTotal()
            }
        })

        binding.btnSaveSection1Changes.setOnClickListener { saveSection1() }
        binding.btnSubmitSection2.setOnClickListener { submitSection2() }

        loadDropdownsAndJc(session)
    }

    private fun loadDropdownsAndJc(session: com.wsregister.data.model.UserSession) {
        lifecycleScope.launch {
            binding.progressBar.visibility = View.VISIBLE
            val result = repo.getDropdowns(session.config.sheetId, session.deviceId)
            result.onSuccess { response ->
                if (response.success) {
                    dropdowns = response
                    AddonResolver.setAddons(response.addons)
                    populateSpinners()
                    loadJc(session)
                } else {
                    showDropdownError(session)
                }
            }
            result.onFailure {
                showDropdownError(session)
            }
        }
    }

    private fun showDropdownError(session: com.wsregister.data.model.UserSession) {
        binding.progressBar.visibility = View.GONE
        binding.btnSaveSection1Changes.isEnabled = false
        binding.btnSubmitSection2.isEnabled = false
        Toast.makeText(this, "Failed to load dropdowns. Form is disabled.", Toast.LENGTH_LONG).show()
        AlertDialog.Builder(this)
            .setTitle("Network Error")
            .setMessage("Failed to load options from the server. Would you like to retry?")
            .setPositiveButton("Retry") { _, _ -> loadDropdownsAndJc(session) }
            .setNegativeButton("Cancel") { _, _ -> finish() }
            .show()
    }

    private fun populateSpinners() {
        val d = dropdowns ?: return
        binding.spinnerTechnician.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, d.technicians).also {
            it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        }
        binding.spinnerFloorSupervisor.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, d.floorSupervisors).also {
            it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        }
        binding.spinnerPendingReason.adapter = ArrayAdapter(
            this,
            android.R.layout.simple_spinner_item,
            listOf("None") + d.pendingReasons
        ).also { it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }

        binding.spinnerEditServiceType.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, d.serviceTypes).also {
            it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        }
        binding.spinnerEditModelName.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, d.modelNames).also {
            it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        }
        val colors = listOf("White", "Yellow", "Black", "Unknown")
        binding.spinnerEditPlateColor.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, colors).also {
            it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        }
    }

    private fun loadJc(session: com.wsregister.data.model.UserSession) {
        lifecycleScope.launch {
            val result = repo.getJCDetail(session.config.sheetId, session.config.sheetName, jcNo, session.deviceId)
            binding.progressBar.visibility = View.GONE
            result.onSuccess { response ->
                val loaded = response.jc
                if (!response.success || loaded == null) {
                    Toast.makeText(this@IntakeDetailActivity, response.message ?: "Failed", Toast.LENGTH_LONG).show()
                    finish()
                    return@onSuccess
                }
                jc = loaded
                bindAll(session)
            }
            result.onFailure {
                Toast.makeText(this@IntakeDetailActivity, "Network error: ${it.message}", Toast.LENGTH_LONG).show()
                finish()
            }
        }
    }

    private fun bindAll(session: com.wsregister.data.model.UserSession) {
        binding.tvClosedBanner.visibility =
            if (jc.jcStatus == JcStatus.JC_CLOSED || jc.jcStatus == "CLOSED") View.VISIBLE else View.GONE

        binding.tvSumParty.text = "👤 ${jc.partyName}"
        binding.tvSumMobile.text = jc.mobile
        binding.tvSumVehicle.text = "🚗 ${jc.vehicleReg}"
        binding.tvSumServiceModel.text = "🔧 ${jc.serviceType}  |  🚙 ${jc.modelName}"
        binding.tvSumEstimate.text = "Estimate: ${jc.estimate.toCurrency()}"

        val canS1 = canEditSection1(session.role, jc)
        binding.cardEditSection1.visibility = if (canS1) View.VISIBLE else View.GONE
        if (canS1) {
            binding.etEditPartyName.setText(jc.partyName)
            binding.etEditMobile.setText(jc.mobile)
            binding.etEditVehicleReg.setText(jc.vehicleReg)
            binding.etEditEstimate.setText(if (jc.estimate > 0) jc.estimate.toString() else "")
            binding.etEditComplaint.setText(jc.complaint)
            selectSpinner(binding.spinnerEditServiceType, jc.serviceType)
            selectSpinner(binding.spinnerEditModelName, jc.modelName)
            selectSpinner(binding.spinnerEditPlateColor, jc.plateColor.ifBlank { "White" })
        }

        // Setup Addons
        selectedAddonIds.clear()
        val addonsStr = jc.addons
        if (!addonsStr.isNullOrEmpty()) {
            val addonsList = addonsStr.split(",").map { it.trim() }.filter { it.isNotEmpty() }
            selectedAddonIds.addAll(addonsList)
        }
        val isEditable = canEditSection1(session.role, jc)
        val d = dropdowns
        if (d != null) {
            val grouped = d.addons.groupBy { it.category }
            val adapter = com.wsregister.ui.jc.addons.AddonCategoryAdapter(grouped, selectedAddonIds, isEditable)
            binding.rvAddonCategories.layoutManager = androidx.recyclerview.widget.LinearLayoutManager(this)
            binding.rvAddonCategories.adapter = adapter
            
            // ConfigEngine visibility
            lifecycleScope.launch {
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, session.role, "rvAddonCategories", binding.rvAddonCategories)
            }
        }

        binding.tvDmsPrefix.text = session.config.dmsPrefix + "-"
        val dmsFull = jc.dmsJcNo
        val pref = session.config.dmsPrefix + "-"
        val num = if (dmsFull.startsWith(pref, ignoreCase = true)) dmsFull.removePrefix(pref) else dmsFull.substringAfterLast("-", "")
        binding.etDmsNumeric.setText(num)
        selectSpinner(binding.spinnerTechnician, jc.technician)
        binding.etJcDate.setText(jc.jcDate.ifBlank { todayDdMmYyyy() })
        selectSpinner(binding.spinnerFloorSupervisor, jc.floorSupervisor)
        binding.etAddlEstimate.setText(if (jc.addlEstimate > 0) jc.addlEstimate.toString() else "")
        binding.etAddlEstNotes.setText(jc.addlEstNotes)
        val pr = jc.pendingReason.ifBlank { "None" }
        selectSpinner(binding.spinnerPendingReason, pr)
        recalcTotal()

        val closed = jc.jcStatus == JcStatus.JC_CLOSED || jc.jcStatus == "CLOSED"
        val s2Editable = !closed && (canFillSection2(session.role, jc, session.userName) || canEditSection2(session.role, jc))
        setSection2Enabled(s2Editable)

        val showS2Btn = !closed && (
            (!jc.section2Locked && canFillSection2(session.role, jc, session.userName)) ||
                canEditSection2(session.role, jc)
            )
        binding.btnSubmitSection2.visibility = if (showS2Btn) View.VISIBLE else View.GONE
        binding.btnSubmitSection2.text = when {
            jc.section2Locked && canEditSection2(session.role, jc) -> "SAVE SECTION 2 CHANGES"
            else -> "SUBMIT & LOCK SECTION 2"
        }

        applyConfigEngineVisibility(session)
    }

    /**
     * Applies Master Sheet visibility/editable/caption rules (Milestone 4
     * ConfigEngine) to each Section 1 and Section 2 field. No-op end to end (each field
     * left exactly as XML/business-logic defined it) when the engine is
     * disabled, offline, or no rule exists for a given field - see the
     * Milestone 0 backward-compatibility contract in ConfigEngineFlags.kt.
     */
    private fun applyConfigEngineVisibility(session: com.wsregister.data.model.UserSession) {
        val role = session.role
        lifecycleScope.launch {
            runCatching {
                // Section 1
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "etPartyName", binding.etEditPartyName)
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "etMobile", binding.etEditMobile)
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "etVehicleReg", binding.etEditVehicleReg)
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "spinnerServiceType", binding.spinnerEditServiceType)
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "spinnerModelName", binding.spinnerEditModelName)
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "spinnerPlateColor", binding.spinnerEditPlateColor)
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "etEstimate", binding.etEditEstimate)
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "etComplaint", binding.etEditComplaint)

                // Section 2
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "etDmsNumeric", binding.etDmsNumeric)
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "spinnerTechnician", binding.spinnerTechnician)
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "etJcDate", binding.etJcDate)
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "spinnerFloorSupervisor", binding.spinnerFloorSupervisor)
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "etAddlEstimate", binding.etAddlEstimate)
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "etAddlEstNotes", binding.etAddlEstNotes)
                com.wsregister.config.ConfigEngine.applyRules(this@IntakeDetailActivity, CONFIG_SCREEN, role, "spinnerPendingReason", binding.spinnerPendingReason)

            }.onFailure { e ->
                android.util.Log.w("IntakeDetailActivity", "ConfigEngine.applyRules failed (non-fatal, legacy layout unaffected): ${e.message}")
            }
        }
    }

    /**
     * Checks ConfigEngine validation regexes for Section 1 / Section 2 fields.
     * Returns error message string if any validation fails, or null if the Master Sheet rules (mandatory / regex) are satisfied or
     * simply don't apply (engine disabled / no rule / no Master Sheet).
     */
    private suspend fun runConfigEngineValidation(session: com.wsregister.data.model.UserSession, payload: Map<String, Any>): String? {
        val role = session.role
        val checks = mutableListOf<Pair<String, String>>()
        
        if (payload.containsKey("partyName")) {
            checks.add("etPartyName" to (payload["partyName"] as? String).orEmpty())
            checks.add("etMobile" to (payload["mobile"] as? String).orEmpty())
            checks.add("etVehicleReg" to (payload["vehicleReg"] as? String).orEmpty())
            checks.add("spinnerServiceType" to (payload["serviceType"] as? String).orEmpty())
            checks.add("spinnerModelName" to (payload["modelName"] as? String).orEmpty())
            checks.add("spinnerPlateColor" to (payload["plateColor"] as? String).orEmpty())
            checks.add("etEstimate" to (payload["estimate"]?.toString()).orEmpty())
            checks.add("etComplaint" to (payload["complaint"] as? String).orEmpty())
        }
        if (payload.containsKey("dmsJcNo")) {
            // we validate the numeric portion for etDmsNumeric to match what the user types
            val dmsNumeric = (payload["dmsJcNo"] as? String).orEmpty().substringAfterLast("-", "")
            checks.add("etDmsNumeric" to dmsNumeric)
            checks.add("spinnerTechnician" to (payload["technician"] as? String).orEmpty())
            checks.add("etJcDate" to (payload["jcDate"] as? String).orEmpty())
            checks.add("spinnerFloorSupervisor" to (payload["floorSupervisor"] as? String).orEmpty())
            checks.add("etAddlEstimate" to (payload["addlEstimate"]?.toString()).orEmpty())
            checks.add("etAddlEstNotes" to (payload["addlEstNotes"] as? String).orEmpty())
            checks.add("spinnerPendingReason" to (payload["pendingReason"] as? String).orEmpty())
        }

        return runCatching {
            for ((fieldId, value) in checks) {
                val result = com.wsregister.config.ConfigEngine.validate(this, CONFIG_SCREEN, role, fieldId, value)
                if (!result.isValid) return@runCatching result.errorMessage ?: "Invalid value for $fieldId"
            }
            null
        }.onFailure { e ->
            android.util.Log.w("IntakeDetailActivity", "ConfigEngine.validate failed (non-fatal, legacy validation stands): ${e.message}")
        }.getOrNull()
    }

    private fun setSection2Enabled(enabled: Boolean) {
        binding.etDmsNumeric.isEnabled = enabled
        binding.spinnerTechnician.isEnabled = enabled
        binding.spinnerFloorSupervisor.isEnabled = enabled
        binding.etAddlEstimate.isEnabled = enabled
        binding.etAddlEstNotes.isEnabled = enabled
        binding.spinnerPendingReason.isEnabled = enabled
        binding.etJcDate.isEnabled = enabled
    }

    private fun selectSpinner(spinner: android.widget.Spinner, value: String) {
        val adapter = spinner.adapter as? ArrayAdapter<*> ?: return
        for (i in 0 until adapter.count) {
            if (adapter.getItem(i)?.toString() == value) {
                spinner.setSelection(i)
                return
            }
        }
    }

    private fun recalcTotal() {
        if (!::jc.isInitialized) return
        val addl = binding.etAddlEstimate.text.toString().toDoubleOrNull() ?: 0.0
        val total = jc.estimate + addl
        binding.tvTotalEstimate.text = String.format(Locale.getDefault(), "Total: ₹ %.1f", total)
    }

    private fun pickJcDate() {
        val cal = Calendar.getInstance()
        val cur = binding.etJcDate.text.toString()
        if (cur.isNotBlank()) {
            runCatching {
                val p = SimpleDateFormat("dd-MMM-yyyy", Locale.getDefault()).parse(cur)
                if (p != null) cal.time = p
            }
        }
        android.app.DatePickerDialog(
            this,
            { _, y, m, d ->
                cal.set(y, m, d)
                binding.etJcDate.setText(SimpleDateFormat("dd-MMM-yyyy", Locale.getDefault()).format(cal.time))
            },
            cal.get(Calendar.YEAR),
            cal.get(Calendar.MONTH),
            cal.get(Calendar.DAY_OF_MONTH)
        ).show()
    }


    private fun todayDdMmYyyy(): String =
        SimpleDateFormat("dd-MMM-yyyy", Locale.getDefault()).format(Date())

    private fun saveSection1() {
        val session = SessionManager.getSession(this) ?: return
        if (!canEditSection1(session.role, jc)) return

        val partyName = binding.etEditPartyName.text.toString().trim()
        val mobile = binding.etEditMobile.text.toString().trim()
        val vehicleReg = binding.etEditVehicleReg.text.toString().trim().uppercase()
        val estimate = binding.etEditEstimate.text.toString().toDoubleOrNull()
        val serviceType = binding.spinnerEditServiceType.selectedItem?.toString()?.trim() ?: ""
        val modelName = binding.spinnerEditModelName.selectedItem?.toString()?.trim() ?: ""
        val plateColor = binding.spinnerEditPlateColor.selectedItem?.toString()?.trim() ?: ""
        val complaint = binding.etEditComplaint.text.toString().trim()

        if (partyName.isEmpty()) {
            binding.etEditPartyName.error = "Required"
            return
        }
        if (!Validators.isValidMobile(mobile)) {
            binding.etEditMobile.error = "Invalid mobile"
            return
        }
        if (!Validators.isValidVehicleReg(vehicleReg)) {
            binding.etEditVehicleReg.error = "Invalid reg"
            return
        }
        if (estimate == null || estimate <= 0) {
            binding.etEditEstimate.error = "Invalid"
            return
        }

        val updates = mutableMapOf<String, Any>(
            "partyName" to partyName,
            "mobile" to mobile,
            "vehicleReg" to vehicleReg,
            "serviceType" to serviceType,
            "modelName" to modelName,
            "plateColor" to plateColor,
            "estimate" to estimate,
            "complaint" to complaint,
            "addons" to selectedAddonIds.joinToString(","),
            "lastOverriddenBy" to session.userName,
            "lastOverriddenAt" to isoUtcNow()
        )

        binding.progressBar.visibility = View.VISIBLE
        lifecycleScope.launch {
            val configError = runConfigEngineValidation(session, updates)
            if (configError != null) {
                binding.progressBar.visibility = View.GONE
                Toast.makeText(this@IntakeDetailActivity, configError, Toast.LENGTH_LONG).show()
                return@launch
            }

            val result = repo.updateJC(session.config.sheetId, session.config.sheetName, jc.jcNo, 1, updates, session.deviceId)
            binding.progressBar.visibility = View.GONE
            result.onSuccess { response ->
                if (response.success) {
                    Toast.makeText(this@IntakeDetailActivity, "Section 1 updated.", Toast.LENGTH_SHORT).show()
                    loadJc(session)
                } else {
                    Toast.makeText(this@IntakeDetailActivity, response.message ?: "Failed", Toast.LENGTH_LONG).show()
                }
            }
            result.onFailure {
                Toast.makeText(this@IntakeDetailActivity, "Network error: ${it.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun submitSection2() {
        val session = SessionManager.getSession(this) ?: return
        val dmsNumeric = binding.etDmsNumeric.text.toString().trim()
        val technician = binding.spinnerTechnician.selectedItem?.toString() ?: ""
        val jcDate = binding.etJcDate.text.toString().trim()
        val floorSup = binding.spinnerFloorSupervisor.selectedItem?.toString() ?: ""
        val addlEstimate = binding.etAddlEstimate.text.toString().toDoubleOrNull() ?: 0.0
        val addlNotes = binding.etAddlEstNotes.text.toString().trim()
        val pendingReason = binding.spinnerPendingReason.selectedItem?.toString() ?: "None"

        if (dmsNumeric.isEmpty()) {
            binding.etDmsNumeric.error = "Required"
            return
        }
        if (technician.isEmpty()) {
            Toast.makeText(this, "Select Technician", Toast.LENGTH_SHORT).show()
            return
        }
        if (jcDate.isBlank()) {
            Toast.makeText(this, "Select JC Date", Toast.LENGTH_SHORT).show()
            return
        }

        val dmsJcNo = "${session.config.dmsPrefix}-$dmsNumeric"
        val total = jc.estimate + addlEstimate
        val updates = mapOf(
            "dmsJcNo" to dmsJcNo,
            "technician" to technician,
            "jcDate" to jcDate,
            "floorSupervisor" to floorSup,
            "addlEstimate" to addlEstimate,
            "addlEstNotes" to addlNotes,
            "totalEstimate" to total,
            "pendingReason" to (if (pendingReason == "None") "" else pendingReason),
            "lockedBy" to session.userName
        )

        binding.progressBar.visibility = View.VISIBLE
        lifecycleScope.launch {
            val configError = runConfigEngineValidation(session, updates)
            if (configError != null) {
                binding.progressBar.visibility = View.GONE
                Toast.makeText(this@IntakeDetailActivity, configError, Toast.LENGTH_LONG).show()
                return@launch
            }

            val firstLock = !jc.section2Locked
            val result: kotlin.Result<com.wsregister.data.model.GenericResponse> =
                if (firstLock && canFillSection2(session.role, jc, session.userName)) {
                    repo.submitSection2(session.config.sheetId, session.config.sheetName, jc.jcNo, updates, session.userName, session.deviceId)
                } else if (canEditSection2(session.role, jc)) {
                    val m = updates.toMutableMap()
                    m["jcStatus"] = JcStatus.JC_OPEN
                    m["section2Locked"] = true
                    m["lockedBy"] = session.userName
                    repo.updateJC(session.config.sheetId, session.config.sheetName, jc.jcNo, 2, m, session.deviceId)
                } else {
                    kotlin.Result.failure(IllegalStateException("No permission"))
                }
            binding.progressBar.visibility = View.GONE
            result.fold(
                onSuccess = { response ->
                    if (response.success) {
                        Toast.makeText(this@IntakeDetailActivity, "Section 2 saved.", Toast.LENGTH_SHORT).show()
                        loadJc(session)
                    } else {
                        Toast.makeText(this@IntakeDetailActivity, response.message ?: "Failed", Toast.LENGTH_LONG).show()
                    }
                },
                onFailure = {
                    Toast.makeText(this@IntakeDetailActivity, it.message ?: "Error", Toast.LENGTH_LONG).show()
                }
            )
        }
    }

    
    private fun isoUtcNow(): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("UTC")
        return fmt.format(Date())
    }

    override fun onSupportNavigateUp(): Boolean {
        onBackPressedDispatcher.onBackPressed()
        return true
    }

    companion object {
        const val EXTRA_JC_NO = "jc_no"
        private val CONFIG_SCREEN = ConfigScreens.INTAKE
    }
}
