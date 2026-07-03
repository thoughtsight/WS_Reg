package com.wsregister.ui.auth

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import android.util.Log
import com.wsregister.config.ConfigSyncManager
import com.wsregister.data.api.WsRepository
import com.wsregister.data.model.UserSession
import com.wsregister.databinding.ActivityAuthBinding
import com.wsregister.ui.dashboard.DashboardActivity
import com.wsregister.utils.SessionManager
import com.wsregister.utils.Validators
import kotlinx.coroutines.launch

class AuthActivity : AppCompatActivity() {

    private lateinit var binding: ActivityAuthBinding
    private val repo = WsRepository()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityAuthBinding.inflate(layoutInflater)
        setContentView(binding.root)

        // Check existing session
        val session = SessionManager.getSession(this)
        if (session != null) {
            navigateToDashboard()
            return
        }

        setupViews()
    }

    private fun setupViews() {
        binding.btnRegister.setOnClickListener { attemptAuth() }



    }



    private fun attemptAuth() {
        val name    = binding.etName.text.toString().trim()
        val mobile  = binding.etMobile.text.toString().trim()
        val appCode = binding.etAppCode.text.toString().trim()

        if (name.isEmpty()) { binding.etName.error = "Enter your name"; return }
        if (!Validators.isValidMobile(mobile)) { binding.etMobile.error = "Enter valid 10-digit mobile"; return }
        if (appCode.isEmpty()) { binding.etAppCode.error = "Enter app code"; return }


        setLoading(true)
        val deviceId = SessionManager.getDeviceId(this)
        if (((applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0)) {
            Log.d("AUTH_DEBUG", "Sending Auth → name=$name, mobile=$mobile, appCode=$appCode")
            Log.d("AUTH_DEBUG", "DeviceId=$deviceId")
        }

        lifecycleScope.launch {
            val result = repo.authenticate(appCode, deviceId, name, mobile)
            setLoading(false)

            result.onSuccess { response ->
                when {
                    response.success && response.status == "APPROVED" -> {

                        val config = response.config ?: run {
                            if (((applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0)) Log.e("AUTH_DEBUG", "❌ CONFIG IS NULL")
                            showStatus("✗ Received empty config from server", true)
                            return@onSuccess
                        }

// ✅ NOW config is SAFE to use
                        if (((applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0)) {
                            Log.d("AUTH_DEBUG", "SUCCESS = ${response.success}")
                            Log.d("AUTH_DEBUG", "STATUS = ${response.status}")
                            Log.d("AUTH_DEBUG", "ROLE = ${response.role}")
                            Log.d("AUTH_DEBUG", "ClientName = ${config.clientName}")
                            Log.d("AUTH_DEBUG", "SheetId = ${config.sheetId}")
                            Log.d("AUTH_DEBUG", "DMS Prefix = ${config.dmsPrefix}")
                        }

                        val session = UserSession(
                            deviceId    = deviceId,
                            userName    = response.advisorName ?: name,
                            mobile      = mobile,
                            role        = response.role ?: "ADVISOR",
                            clientCode  = response.clientCode ?: "",
                            config      = config
                        )
                        if (((applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0)) {
                            Log.d("AUTH_DEBUG", "ClientName = ${response.config?.clientName}")
                            Log.d("AUTH_DEBUG", "Prefix = ${response.config?.prefix}")
                            Log.d("AUTH_DEBUG", "DMS Prefix = ${response.config?.dmsPrefix}")
                            Log.d("AUTH_DEBUG", "Role = ${response.role}")
                        }
                        SessionManager.saveSession(this@AuthActivity, session)

                        // Configuration Engine (Milestone 3): best-effort only.
                        // Fire-and-forget — does NOT block navigation below.
                        // Runs on its own application-lifetime scope so it
                        // survives this Activity finishing immediately after.
                        // Success -> cached in Room for later milestones.
                        // Failure -> logged and ignored; legacy behavior
                        // (Milestone 0 contract) is completely unaffected.
                        ConfigSyncManager.syncInBackground(this@AuthActivity, deviceId)

                        navigateToDashboard()
                    }
                    response.status == "PENDING" ->
                        showStatus("⏳ ${response.message ?: "Registration submitted. Awaiting admin approval."}", false)
                    else ->
                        showStatus("✗ ${response.message ?: "Auth failed"}", true)
                }
            }
            result.onFailure {
                if (((applicationInfo.flags and android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0)) Log.e("AUTH_DEBUG", "ERROR = ${it.message}")
                showStatus("✗ Network error: ${it.message}", true)
            }
        }
    }

    private fun showStatus(msg: String, isError: Boolean) {
        binding.tvStatus.apply {
            text = msg
            setTextColor(resources.getColor(if (isError) android.R.color.holo_red_dark else android.R.color.holo_orange_dark, null))
            visibility = View.VISIBLE
        }
    }

    private fun setLoading(loading: Boolean) {
        binding.progressBar.visibility = if (loading) View.VISIBLE else View.GONE
        binding.btnRegister.isEnabled = !loading
    }

    private fun navigateToDashboard() {
        startActivity(Intent(this, DashboardActivity::class.java))
        finish()
    }
}
