package com.wsregister.config

/**
 * ── Backward Compatibility Kill-Switch (Milestone 0) ─────────────────────
 *
 * The Configuration Engine (Room-backed FieldMaster / FormConfiguration
 * rules) is an ENHANCEMENT LAYER on top of the existing hardcoded XML
 * screens. It must never become a hard dependency of login or the core
 * Job Card flows (Section 1 / Section 2 / Final Inspection).
 *
 * Contract for all future milestones consuming this flag:
 *   1. Every ConfigEngine call site (Auth, JcForm, IntakeDetail, etc.)
 *      MUST check [isEnabled] before doing anything with Room/config data.
 *   2. Every ConfigEngine call MUST be wrapped so that any failure
 *      (network error, missing FieldID, empty FormConfiguration, Room
 *      exception) is caught and silently falls back to the existing
 *      legacy behavior — never a crash, never a blocked screen.
 *   3. Setting [isEnabled] = false must be sufficient, on its own, to
 *      fully restore pre-ConfigEngine behavior with zero other code
 *      changes. This is the documented Rollback path for every
 *      milestone from here on.
 *
 * Nothing in the app reads this flag yet — it has zero effect on current
 * behavior. It exists so later milestones have a single, pre-agreed
 * on/off switch instead of inventing one under pressure.
 */
object ConfigEngineFlags {

    /**
     * Master on/off switch for the entire Configuration Engine feature.
     * Defaults to false: legacy XML/hardcoded behavior only.
     *
     * TEMPORARY DEVELOPMENT FLAG — hardcoded during Milestones 0-8 rollout.
     * TODO: Replace with AppConfig.CONFIG_ENGINE_ENABLED
     *       loaded from the Master Sheet (via loadConfiguration()/Room),
     *       once Milestones 1-4 are merged and verified. At that point
     *       this hardcoded default should only serve as the fallback
     *       value used when AppConfig itself is unreachable/missing.
     */
    var isEnabled: Boolean = false
        private set

    /** For debug/test builds only — never call from production UI flows. */
    fun setEnabledForTesting(enabled: Boolean) {
        isEnabled = enabled
    }

    /**
     * Runs [block] only if the engine is enabled AND does not throw.
     * Any exception or disabled state results in [fallback] being
     * returned, guaranteeing legacy behavior is preserved.
     */
    inline fun <T> runOrFallback(fallback: T, block: () -> T): T {
        if (!isEnabled) return fallback
        return try {
            block()
        } catch (_: Throwable) {
            fallback
        }
    }
}
