package com.wsregister.config

import android.content.Context
import android.util.Log
import android.view.View
import android.widget.CheckBox
import android.widget.TextView
import com.google.android.material.textfield.TextInputLayout

/**
 * Centralized Configuration Engine (Milestone 4).
 *
 * Talks ONLY to [ConfigRepository] — never to Room, ConfigDao,
 * ConfigDatabase, or any Entity class directly. See ConfigRepository.kt for the
 * layering rationale (Activity -> ConfigEngine -> ConfigRepository ->
 * Room DAO). This means ConfigEngine has zero knowledge of how or
 * where configuration is actually stored.
 *
 * BACKWARD COMPATIBILITY CONTRACT (Milestone 0):
 *   - Every public function is safe to call unconditionally, from any
 *     Activity, at any time.
 *   - If [ConfigEngineFlags.isEnabled] is false, no rule exists, the
 *     repository throws, or anything else goes wrong: silent no-op.
 *     The View / validation result is left exactly as the legacy
 *     XML/hardcoded behavior would produce it.
 *   - Never reorders or reinflates XML — only mutates properties
 *     (visibility, enabled/clickable, hint/text) of the View passed in.
 */
object ConfigEngine {

    private const val TAG = "ConfigEngine"

    @Volatile
    private var repository: ConfigRepository? = null

    /** Optional explicit init (e.g. from Application.onCreate). Idempotent. */
    @Synchronized
    fun init(context: Context) {
        if (repository == null) repository = RoomConfigRepository(context)
    }

    @Synchronized
    private fun repositoryFor(context: Context): ConfigRepository =
        repository ?: RoomConfigRepository(context.applicationContext).also { repository = it }

    /** Test/DI seam — allows substituting a fake ConfigRepository in unit tests. */
    @Synchronized
    fun setRepositoryForTesting(repo: ConfigRepository?) {
        repository = repo
    }

    /**
     * Looks up the rule for (screen, role, fieldId) and applies it to [view],
     * combined with the View's CURRENT state via AND-only logic:
     *
     *     Final Visible  = ExistingVisible AND ConfigVisible
     *     Final Editable = ExistingEditable AND ConfigEditable
     *
     * CONFIGURATION MUST NEVER OVERRIDE EXISTING BUSINESS RULES. It may
     * only ADD restrictions on top of whatever applyEditPolicy(), closed-
     * JC checks, role locks, etc. have already decided. If a field was
     * already hidden/disabled for a business reason before this call,
     * ConfigEngine can NEVER re-show or re-enable it — it can only hide
     * it further / keep it disabled. A rule that says "visible"/"editable"
     * simply leaves an already-visible/editable View unchanged.
     *
     *   - CaptionOverride -> best-effort hint/text update (TextInputLayout
     *     hint, CheckBox/TextView text). Not a restriction, so applied
     *     independent of the AND logic above. Full polymorphic caption
     *     handling across every input type is completed in Milestone 6 —
     *     this is a safe baseline covering the common cases now.
     *
     * No-op (View untouched) if the engine is disabled, no rule is found,
     * or the lookup/mutation throws for any reason.
     *
     * IMPORTANT: call this AFTER all business-logic-driven visibility/
     * enabled state has already been set on [view] for the current
     * screen state, so "existing" reflects the real business decision.
     */
    suspend fun applyRules(
        context: Context,
        screen: String,
        role: String,
        fieldId: String,
        view: View
    ) {
        if (!ConfigEngineFlags.isEnabled) return

        val rule = runCatching { repositoryFor(context).getRule(screen, role, fieldId) }
            .onFailure { Log.w(TAG, "applyRules lookup failed for '$fieldId' (non-fatal): ${it.message}") }
            .getOrNull() ?: return

        runCatching {
            val existingVisible = view.visibility == View.VISIBLE
            val existingEditable = view.isEnabled

            val finalVisible = existingVisible && rule.isVisible
            val finalEditable = existingEditable && rule.isEditable

            view.visibility = if (finalVisible) View.VISIBLE else View.GONE
            view.isEnabled = finalEditable
            view.isClickable = finalEditable

            if (rule.captionOverride.isNotBlank()) {
                when (view) {
                    is TextInputLayout -> view.hint = rule.captionOverride
                    is CheckBox -> view.text = rule.captionOverride
                    is TextView -> view.text = rule.captionOverride
                }
            }
        }.onFailure { Log.w(TAG, "applyRules mutation failed for '$fieldId' (non-fatal): ${it.message}") }
    }

    data class ValidationResult(val isValid: Boolean, val errorMessage: String? = null)

    /**
     * Validates [value] against the Master Sheet rule for (screen, role,
     * fieldId): mandatory check first, then ValidationRegex if present.
     *
     * Always returns valid=true if the engine is disabled or no rule
     * exists — legacy hardcoded validation in the Activity remains the
     * authority in that case (Milestone 0 contract).
     */
    suspend fun validate(
        context: Context,
        screen: String,
        role: String,
        fieldId: String,
        value: String
    ): ValidationResult {
        if (!ConfigEngineFlags.isEnabled) return ValidationResult(isValid = true)

        val rule = runCatching { repositoryFor(context).getRule(screen, role, fieldId) }
            .onFailure { Log.w(TAG, "validate lookup failed for '$fieldId' (non-fatal): ${it.message}") }
            .getOrNull() ?: return ValidationResult(isValid = true)

        if (rule.isMandatory && value.isBlank()) {
            return ValidationResult(isValid = false, errorMessage = "This field is required")
        }
        if (rule.validationRegex.isNotBlank()) {
            val matches = runCatching { value.matches(Regex(rule.validationRegex)) }
                .getOrDefault(true) // malformed regex on the sheet must never block the user
            if (!matches) return ValidationResult(isValid = false, errorMessage = "Invalid format")
        }
        return ValidationResult(isValid = true)
    }
}
