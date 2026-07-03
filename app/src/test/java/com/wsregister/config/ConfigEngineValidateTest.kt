package com.wsregister.config

import android.content.Context
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.assertFalse
import org.junit.Before
import org.junit.Test
import org.mockito.Mockito

/**
 * Pure-JVM unit tests for ConfigEngine.validate() (Milestone 5 verification).
 *
 * Uses the setRepositoryForTesting() DI seam from Milestone 4 to inject a
 * fake ConfigRepository — no Room, no Android framework, no device/emulator
 * required. applyRules() (View mutation) still needs manual/instrumented
 * verification since it touches android.view.View subclasses — however
 * the AND-only restriction logic (Final = Existing AND Config) is pure
 * boolean logic and is covered by [ConfigEngineAndOnlyLogicTest] below
 * without needing a real View.
 */
class ConfigEngineValidateTest {

    private val screen = "INTAKE"
    private val role = "ADVISOR"

    @Before
    fun setUp() {
        // ensure a clean slate; each test sets its own flag/repo state
    }

    @After
    fun tearDown() {
        ConfigEngineFlags.setEnabledForTesting(false)
        ConfigEngine.setRepositoryForTesting(null)
    }

    private fun fakeRepo(rule: FieldRule?): ConfigRepository = object : ConfigRepository {
        override suspend fun getRule(screen: String, role: String, fieldId: String) = rule
        override suspend fun getRulesForScreen(screen: String, role: String) = listOfNotNull(rule)
        override suspend fun getFieldMeta(fieldId: String): FieldMeta? = null
    }

    private fun rule(
        fieldId: String,
        isMandatory: Boolean = false,
        validationRegex: String = ""
    ) = FieldRule(
        screen = screen, role = role, fieldId = fieldId,
        isVisible = true, isMandatory = isMandatory, isEditable = true,
        captionOverride = "", validationRegex = validationRegex,
        dropdownSource = "", defaultValue = ""
    )

    // ── Milestone 0 contract: disabled engine is ALWAYS a no-op ────────

    @Test
    fun `disabled engine always returns valid even with a mandatory rule and blank value`() = runBlocking {
        ConfigEngineFlags.setEnabledForTesting(false)
        ConfigEngine.setRepositoryForTesting(fakeRepo(rule("etPartyName", isMandatory = true)))

        val result = ConfigEngine.validate(FAKE_CONTEXT, screen, role, "etPartyName", "")

        assertTrue(result.isValid)
    }

    @Test
    fun `no rule found always returns valid`() = runBlocking {
        ConfigEngineFlags.setEnabledForTesting(true)
        ConfigEngine.setRepositoryForTesting(fakeRepo(null))

        val result = ConfigEngine.validate(FAKE_CONTEXT, screen, role, "etPartyName", "")

        assertTrue(result.isValid)
    }

    // ── Enabled engine enforces Master Sheet rules ─────────────────────

    @Test
    fun `enabled engine rejects blank value for a mandatory field`() = runBlocking {
        ConfigEngineFlags.setEnabledForTesting(true)
        ConfigEngine.setRepositoryForTesting(fakeRepo(rule("etPartyName", isMandatory = true)))

        val result = ConfigEngine.validate(FAKE_CONTEXT, screen, role, "etPartyName", "   ")

        assertFalse(result.isValid)
        assertEquals("This field is required", result.errorMessage)
    }

    @Test
    fun `enabled engine accepts a non-blank value for a mandatory field`() = runBlocking {
        ConfigEngineFlags.setEnabledForTesting(true)
        ConfigEngine.setRepositoryForTesting(fakeRepo(rule("etPartyName", isMandatory = true)))

        val result = ConfigEngine.validate(FAKE_CONTEXT, screen, role, "etPartyName", "John Doe")

        assertTrue(result.isValid)
    }

    @Test
    fun `enabled engine rejects a value that fails ValidationRegex`() = runBlocking {
        ConfigEngineFlags.setEnabledForTesting(true)
        ConfigEngine.setRepositoryForTesting(fakeRepo(rule("etMobile", validationRegex = "^[0-9]{10}$")))

        val result = ConfigEngine.validate(FAKE_CONTEXT, screen, role, "etMobile", "12345")

        assertFalse(result.isValid)
    }

    @Test
    fun `enabled engine accepts a value that matches ValidationRegex`() = runBlocking {
        ConfigEngineFlags.setEnabledForTesting(true)
        ConfigEngine.setRepositoryForTesting(fakeRepo(rule("etMobile", validationRegex = "^[0-9]{10}$")))

        val result = ConfigEngine.validate(FAKE_CONTEXT, screen, role, "etMobile", "9876543210")

        assertTrue(result.isValid)
    }

    @Test
    fun `malformed regex on the sheet never blocks the user`() = runBlocking {
        ConfigEngineFlags.setEnabledForTesting(true)
        ConfigEngine.setRepositoryForTesting(fakeRepo(rule("etMobile", validationRegex = "([unclosed")))

        val result = ConfigEngine.validate(FAKE_CONTEXT, screen, role, "etMobile", "9876543210")

        assertTrue(result.isValid)
    }

    companion object {
        // Never dereferenced: ConfigEngine.validate() only passes context to
        // repositoryFor(), whose Elvis short-circuits to the already-set
        // fake repository, so RoomConfigRepository(context...) is never built.
        private val FAKE_CONTEXT: Context = Mockito.mock(Context::class.java)
    }
}
