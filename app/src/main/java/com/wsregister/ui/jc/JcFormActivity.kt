package com.wsregister.ui.jc

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.util.Log
import android.view.View
import android.widget.ArrayAdapter
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.AppCompatCheckBox
import androidx.lifecycle.lifecycleScope
import com.wsregister.config.ConfigEngine
import com.wsregister.config.ConfigScreens
import com.wsregister.data.api.WsRepository
import com.wsregister.data.model.DropdownsResponse
import com.wsregister.data.model.JcItem
import com.wsregister.data.model.JcStatus
import com.wsregister.databinding.ActivityJcFormBinding
import com.wsregister.utils.AddonResolver
import com.wsregister.utils.SessionManager
import com.wsregister.utils.Validators
import com.wsregister.utils.canEditSection1
import com.wsregister.utils.isAdvisor
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class JcFormActivity : AppCompatActivity() {

    private lateinit var binding: ActivityJcFormBinding
    private val repo = WsRepository()
    private var dropdowns: DropdownsResponse? = null
    private var existingJc: JcItem? = null
    private var jcNoExtra: String = ""

    // Configuration Engine (Milestone 5, Stage 1 — JcFormActivity ONLY).
    // Screen name matches the Master Sheet 'FormConfiguration' sample
    // rows (see generate_excel.py). Backward-compat: when the engine is
    // disabled or no rule exists for a field, ConfigEngine.applyRules /
    // .validate are guaranteed no-ops — see ConfigEngine.kt.
    private val CONFIG_SCREEN = "INTAKE"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityJcFormBinding.inflate(layoutInflater)
        setContentView(binding.root)

        val session = SessionManager.getSession(this) ?: run { finish(); return }

        setSupportActionBar(binding.toolbar)
        supportActionBar?.setDisplayHomeAsUpEnabled(true)

        jcNoExtra = intent.getStringExtra(EXTRA_JC_NO)?.trim().orEmpty()
        if (jcNoExtra.isNotEmpty()) {
            supportActionBar?.title = "Job Card"
            binding.tvGeneratedJcNo.visibility = View.VISIBLE
            binding.tvGeneratedJcNo.text = "JC No: $jcNoExtra"
            binding.btnSubmitSection1.visibility = View.GONE
            loadExistingJc(jcNoExtra, session)
        } else {
            supportActionBar?.title = "New Job Card"
        }

        setupPlateColorSpinner()
        loadDropdowns()
        setupSection1()
    }

    private fun setupPlateColorSpinner() {
        val colors = listOf("White", "Yellow", "Black", "Unknown")
        binding.spinnerPlateColor.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, colors).also {
            it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        }
        binding.spinnerPlateColor.setSelection(0)
    }

    private fun loadDropdowns() {
        val session = SessionManager.getSession(this) ?: return
        binding.progressDropdowns.visibility = View.VISIBLE
        lifecycleScope.launch {
            val result = repo.getDropdowns(session.config.sheetId, session.deviceId)
            binding.progressDropdowns.visibility = View.GONE
            result.onSuccess { response ->
                if (response.success) {
                    dropdowns = response
                    AddonResolver.setAddons(response.addons)
                    populateSection1Dropdowns(response)
                } else {
                    showDropdownError()
                }
            }
            result.onFailure {
                showDropdownError()
            }
        }
    }

    private fun showDropdownError() {
        binding.btnSubmitSection1.isEnabled = false
        Toast.makeText(this, "Failed to load dropdowns. Form is disabled.", Toast.LENGTH_LONG).show()
        AlertDialog.Builder(this)
            .setTitle("Network Error")
            .setMessage("Failed to load options from the server. Would you like to retry?")
            .setPositiveButton("Retry") { _, _ -> loadDropdowns() }
            .setNegativeButton("Cancel") { _, _ -> finish() }
            .show()
    }

    private fun populateSection1Dropdowns(d: DropdownsResponse) {
        binding.spinnerServiceType.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, d.serviceTypes).also {
            it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        }
        binding.spinnerModelName.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, d.modelNames).also {
            it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        }
        existingJc?.let { applyJcToFormAfterDropdowns(it) }
        applyConfigEngineVisibility()
    }

    private fun loadExistingJc(jcNo: String, session: com.wsregister.data.model.UserSession) {
        binding.progressBar.visibility = View.VISIBLE
        lifecycleScope.launch {
            val result = repo.getJCDetail(session.config.sheetId, session.config.sheetName, jcNo, session.deviceId)
            binding.progressBar.visibility = View.GONE
            result.onSuccess { response ->
                val jc = response.jc
                if (!response.success || jc == null) {
                    Toast.makeText(this@JcFormActivity, response.message ?: "Load failed", Toast.LENGTH_LONG).show()
                    finish()
                    return@onSuccess
                }
                existingJc = jc
                applyJcToFormAfterDropdowns(jc)
                applyEditPolicy(session, jc)
            }
            result.onFailure {
                Toast.makeText(this@JcFormActivity, "Network error: ${it.message}", Toast.LENGTH_LONG).show()
                finish()
            }
        }
    }

    private fun applyJcToFormAfterDropdowns(jc: JcItem) {
        if (dropdowns == null) return
        binding.etPartyName.setText(jc.partyName)
        binding.etMobile.setText(jc.mobile)
        binding.etVehicleReg.setText(jc.vehicleReg)
        binding.etComplaint.setText(jc.complaint)
        selectSpinnerValue(binding.spinnerServiceType, jc.serviceType)
        selectSpinnerValue(binding.spinnerModelName, jc.modelName)
        selectSpinnerValue(binding.spinnerPlateColor, jc.plateColor.ifBlank { "White" })
    }

    private fun selectSpinnerValue(spinner: android.widget.Spinner, value: String) {
        val adapter = spinner.adapter as? ArrayAdapter<*> ?: return
        for (i in 0 until adapter.count) {
            if (adapter.getItem(i)?.toString() == value) {
                spinner.setSelection(i)
                return
            }
        }
    }

    private fun setYesNo(yes: AppCompatCheckBox, no: AppCompatCheckBox, raw: String) {
        val v = raw.uppercase()
        if (v == "YES") {
            yes.isChecked = true
            no.isChecked = false
        } else {
            yes.isChecked = false
            no.isChecked = true
        }
    }

    private fun applyEditPolicy(session: com.wsregister.data.model.UserSession, jc: JcItem) {
        val closedLike = jc.jcStatus == JcStatus.JC_CLOSED || jc.jcStatus == "CLOSED"
        val allowEdit = !closedLike && canEditSection1(session.role, jc)
        setSection1Enabled(allowEdit)
        binding.btnSubmitSection1.visibility =
            if (closedLike || jc.jcStatus != JcStatus.INTAKE_OPEN) View.GONE
            else if (allowEdit) View.VISIBLE
            else View.GONE
        if (allowEdit) {
            binding.btnSubmitSection1.text = "SAVE SECTION 1 CHANGES"
        }
        // Config Engine runs AFTER the business lock/permission decision.
        // ConfigEngine.applyRules() is AND-only (Final = Existing AND
        // Config) — it can only further hide/disable fields, and can
        // NEVER re-show or re-enable a field that applyEditPolicy() /
        // the closed-JC check already disabled above.
        applyConfigEngineVisibility()
    }

    /**
     * Applies Master Sheet visibility/editable/caption rules (Milestone 4
     * ConfigEngine) to each Section 1 field. No-op end to end (each field
     * left exactly as XML/business-logic defined it) when the engine is
     * disabled, offline, or no rule exists for a given field — see the
     * Milestone 0 backward-compatibility contract in ConfigEngineFlags.kt.
     */
    private fun applyConfigEngineVisibility() {
        val session = SessionManager.getSession(this) ?: return
        val role = session.role
        lifecycleScope.launch {
            runCatching {
                ConfigEngine.applyRules(this@JcFormActivity, CONFIG_SCREEN, role, "etPartyName", binding.etPartyName)
                ConfigEngine.applyRules(this@JcFormActivity, CONFIG_SCREEN, role, "etMobile", binding.etMobile)
                ConfigEngine.applyRules(this@JcFormActivity, CONFIG_SCREEN, role, "etVehicleReg", binding.etVehicleReg)
                ConfigEngine.applyRules(this@JcFormActivity, CONFIG_SCREEN, role, "spinnerServiceType", binding.spinnerServiceType)
                ConfigEngine.applyRules(this@JcFormActivity, CONFIG_SCREEN, role, "spinnerModelName", binding.spinnerModelName)
                ConfigEngine.applyRules(this@JcFormActivity, CONFIG_SCREEN, role, "spinnerPlateColor", binding.spinnerPlateColor)
                ConfigEngine.applyRules(this@JcFormActivity, CONFIG_SCREEN, role, "etComplaint", binding.etComplaint)
            }.onFailure {
                Log.w("JcFormActivity", "ConfigEngine.applyRules failed (non-fatal, legacy layout unaffected): ${it.message}")
            }
        }
    }

    /**
     * Supplementary validation ON TOP OF the existing hardcoded checks in
     * [collectSection1Payload] (which are NEVER removed — Milestone 0
     * requires Stage 1 to keep working exactly as before if configuration
     * is unavailable). Returns an error message to show and abort on, or
     * null if the Master Sheet rules (mandatory / regex) are satisfied or
     * simply don't apply (engine disabled / no rule / no Master Sheet).
     */
    private suspend fun runConfigEngineValidation(session: com.wsregister.data.model.UserSession, payload: Map<String, Any>): String? {
        val role = session.role
        val checks = listOf(
            "etPartyName" to (payload["partyName"] as? String).orEmpty(),
            "etMobile" to (payload["mobile"] as? String).orEmpty(),
            "etVehicleReg" to (payload["vehicleReg"] as? String).orEmpty(),
            "spinnerServiceType" to (payload["serviceType"] as? String).orEmpty(),
            "spinnerModelName" to (payload["modelName"] as? String).orEmpty(),
            "spinnerPlateColor" to (payload["plateColor"] as? String).orEmpty(),
            "etComplaint" to (payload["complaint"] as? String).orEmpty()
        )
        return runCatching {
            for ((fieldId, value) in checks) {
                val result = ConfigEngine.validate(this, CONFIG_SCREEN, role, fieldId, value)
                if (!result.isValid) return@runCatching result.errorMessage ?: "Invalid value for $fieldId"
            }
            null
        }.onFailure {
            Log.w("JcFormActivity", "ConfigEngine.validate failed (non-fatal, legacy validation stands): ${it.message}")
        }.getOrNull()
    }

    private fun setupSection1() {
        binding.btnCall.setOnClickListener {
            val mobile = binding.etMobile.text.toString().trim()
            if (mobile.length == 10) {
                startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$mobile")))
            } else {
                Toast.makeText(this, "Enter valid mobile number first", Toast.LENGTH_SHORT).show()
            }
        }
        binding.btnSubmitSection1.setOnClickListener {
            val s = SessionManager.getSession(this) ?: return@setOnClickListener
            if (jcNoExtra.isNotEmpty() && existingJc == null) {
                Toast.makeText(this, "Loading job card…", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            val ex = existingJc
            if (ex != null && canEditSection1(s.role, ex)) saveSection1Changes()
            else submitNewSection1()
        }
    }

    private fun collectSection1Payload(session: com.wsregister.data.model.UserSession): Map<String, Any>? {
        if (dropdowns == null) {
            Toast.makeText(this, "Please wait for dropdowns to load.", Toast.LENGTH_LONG).show()
            return null
        }
        if (dropdowns!!.serviceTypes.isEmpty() || dropdowns!!.modelNames.isEmpty()) {
            Toast.makeText(this, "Service types or models are empty.", Toast.LENGTH_LONG).show()
            return null
        }
        val partyName = binding.etPartyName.text.toString().trim()
        val mobile = binding.etMobile.text.toString().trim()
        val vehicleReg = binding.etVehicleReg.text.toString().trim().uppercase()
        val serviceType = binding.spinnerServiceType.selectedItem?.toString()?.trim() ?: ""
        val modelName = binding.spinnerModelName.selectedItem?.toString()?.trim() ?: ""
        val plateColor = binding.spinnerPlateColor.selectedItem?.toString()?.trim() ?: ""
        val complaint = binding.etComplaint.text.toString().trim()

        if (partyName.isEmpty()) {
            binding.etPartyName.error = "Required"
            return null
        }
        if (!Validators.isValidMobile(mobile)) {
            binding.etMobile.error = "Enter valid 10-digit mobile"
            return null
        }
        if (!Validators.isValidVehicleReg(vehicleReg)) {
            binding.tvVehicleRegHelper.visibility = android.view.View.VISIBLE
        } else {
            binding.tvVehicleRegHelper.visibility = android.view.View.GONE
        }
        if (serviceType.isEmpty()) {
            Toast.makeText(this, "Select Service Type", Toast.LENGTH_SHORT).show()
            return null
        }
        if (modelName.isEmpty()) {
            Toast.makeText(this, "Select Model Name", Toast.LENGTH_SHORT).show()
            return null
        }
        if (plateColor.isEmpty()) {
            Toast.makeText(this, "Select Plate Color", Toast.LENGTH_SHORT).show()
            return null
        }

        return mapOf(
            "partyName" to partyName,
            "mobile" to mobile,
            "vehicleReg" to vehicleReg,
            "serviceType" to serviceType,
            "modelName" to modelName,
            "plateColor" to plateColor,
            "complaint" to complaint,
            "advisorName" to session.userName,
            "advisorMobile" to session.mobile,
            "clientCode" to session.clientCode,
            "prefix" to session.config.prefix.ifBlank { "JC" }
        )
    }

    private fun submitNewSection1() {
        val session = SessionManager.getSession(this) ?: return
        val base = collectSection1Payload(session) ?: return
        val jcData = base.toMutableMap()
        jcData["jcStatus"] = JcStatus.INTAKE_OPEN
        jcData["section1Locked"] = true
        jcData["createdAt"] = isoUtcNow()

        setLoading(true)
        lifecycleScope.launch {
            val configError = runConfigEngineValidation(session, jcData)
            if (configError != null) {
                setLoading(false)
                Toast.makeText(this@JcFormActivity, configError, Toast.LENGTH_LONG).show()
                return@launch
            }
            val result = repo.saveJC(session.config.sheetId, session.config.sheetName, jcData, session.deviceId)
            setLoading(false)
            result.onSuccess { response ->
                if (response.success) {
                    Toast.makeText(this@JcFormActivity, "JC created. Vehicle added to Intake.", Toast.LENGTH_SHORT).show()
                    finish()
                } else {
                    Toast.makeText(this@JcFormActivity, response.message ?: "Save failed", Toast.LENGTH_LONG).show()
                }
            }
            result.onFailure {
                Log.e("JC_SAVE", "save failed", it)
                Toast.makeText(this@JcFormActivity, "Network error: ${it.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun saveSection1Changes() {
        val session = SessionManager.getSession(this) ?: return
        val jc = existingJc ?: return
        val base = collectSection1Payload(session) ?: return
        val updates = base.toMutableMap()
        updates["lastOverriddenBy"] = session.userName
        updates["lastOverriddenAt"] = isoUtcNow()

        setLoading(true)
        lifecycleScope.launch {
            val configError = runConfigEngineValidation(session, updates)
            if (configError != null) {
                setLoading(false)
                Toast.makeText(this@JcFormActivity, configError, Toast.LENGTH_LONG).show()
                return@launch
            }
            val result = repo.updateJC(session.config.sheetId, session.config.sheetName, jc.jcNo, 1, updates, session.deviceId)
            setLoading(false)
            result.onSuccess { response ->
                if (response.success) {
                    Toast.makeText(this@JcFormActivity, "Section 1 updated.", Toast.LENGTH_SHORT).show()
                    finish()
                } else {
                    Toast.makeText(this@JcFormActivity, response.message ?: "Update failed", Toast.LENGTH_LONG).show()
                }
            }
            result.onFailure {
                Toast.makeText(this@JcFormActivity, "Network error: ${it.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun setSection1Enabled(enabled: Boolean) {
        listOf(binding.etPartyName, binding.etMobile, binding.etVehicleReg, binding.etComplaint).forEach {
            it.isEnabled = enabled
        }
        binding.spinnerServiceType.isEnabled = enabled
        binding.spinnerModelName.isEnabled = enabled
        binding.spinnerPlateColor.isEnabled = enabled
    }

    private fun setLoading(loading: Boolean) {
        binding.progressBar.visibility = if (loading) View.VISIBLE else View.GONE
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
        const val EXTRA_IS_NEW = "is_new"
        const val EXTRA_JC_NO = "jc_no"
        private val CONFIG_SCREEN = ConfigScreens.INTAKE
    }
}
