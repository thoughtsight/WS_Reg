package com.wsregister.config

import android.content.Context
import android.view.View
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Test
import org.mockito.Mockito
import org.mockito.Mockito.verify
import org.mockito.Mockito.never

/**
 * Verifies the correction requested after Milestone 5 Stage 1:
 *
 *     Final Visible  = ExistingVisible AND ConfigVisible
 *     Final Editable = ExistingEditable AND ConfigEditable
 *
 * ConfigEngine.applyRules() must NEVER relax an existing business
 * restriction (re-show a hidden field, re-enable a disabled field) —
 * it may only add further restriction. These tests mock android.view.View
 * (plain JVM, no emulator/instrumentation needed) to assert exactly that.
 */
class ConfigEngineAndOnlyLogicTest {

    private val screen = "INTAKE"
    private val role = "ADVISOR"
    private val fieldId = "etPartyName"
    private val context: Context = Mockito.mock(Context::class.java)

    @After
    fun tearDown() {
        ConfigEngineFlags.setEnabledForTesting(false)
        ConfigEngine.setRepositoryForTesting(null)
    }

    private fun fakeRepo(isVisible: Boolean, isEditable: Boolean): ConfigRepository = object : ConfigRepository {
        override suspend fun getRule(screen: String, role: String, fieldId: String) = FieldRule(
            screen = screen, role = role, fieldId = fieldId,
            isVisible = isVisible, isMandatory = false, isEditable = isEditable,
            captionOverride = "", validationRegex = "", dropdownSource = "", defaultValue = ""
        )
        override suspend fun getRulesForScreen(screen: String, role: String) = emptyList<FieldRule>()
        override suspend fun getFieldMeta(fieldId: String): FieldMeta? = null
    }

    private fun mockView(visible: Boolean, enabled: Boolean): View {
        val view = Mockito.mock(View::class.java)
        Mockito.`when`(view.visibility).thenReturn(if (visible) View.VISIBLE else View.GONE)
        Mockito.`when`(view.isEnabled).thenReturn(enabled)
        return view
    }

    // ── Visibility: config can only hide, never re-show ────────────────

    @Test
    fun `config Visible=true never re-shows a field already hidden by business logic`() = runBlocking {
        ConfigEngineFlags.setEnabledForTesting(true)
        ConfigEngine.setRepositoryForTesting(fakeRepo(isVisible = true, isEditable = true))
        val view = mockView(visible = false, enabled = true) // business logic already hid it

        ConfigEngine.applyRules(context, screen, role, fieldId, view)

        verify(view, never()).visibility = View.VISIBLE
        verify(view).visibility = View.GONE
    }

    @Test
    fun `config Visible=false hides a field that business logic left visible`() = runBlocking {
        ConfigEngineFlags.setEnabledForTesting(true)
        ConfigEngine.setRepositoryForTesting(fakeRepo(isVisible = false, isEditable = true))
        val view = mockView(visible = true, enabled = true)

        ConfigEngine.applyRules(context, screen, role, fieldId, view)

        verify(view).visibility = View.GONE
    }

    @Test
    fun `config Visible=true leaves an already-visible field visible`() = runBlocking {
        ConfigEngineFlags.setEnabledForTesting(true)
        ConfigEngine.setRepositoryForTesting(fakeRepo(isVisible = true, isEditable = true))
        val view = mockView(visible = true, enabled = true)

        ConfigEngine.applyRules(context, screen, role, fieldId, view)

        verify(view).visibility = View.VISIBLE
    }

    // ── Editable: config can only disable, never re-enable ─────────────

    @Test
    fun `config Editable=true never re-enables a field already disabled by business logic`() = runBlocking {
        ConfigEngineFlags.setEnabledForTesting(true)
        ConfigEngine.setRepositoryForTesting(fakeRepo(isVisible = true, isEditable = true))
        val view = mockView(visible = true, enabled = false) // business logic already disabled it

        ConfigEngine.applyRules(context, screen, role, fieldId, view)

        verify(view, never()).isEnabled = true
        verify(view).isEnabled = false
        verify(view).isClickable = false
    }

    @Test
    fun `config Editable=false disables a field that business logic left enabled`() = runBlocking {
        ConfigEngineFlags.setEnabledForTesting(true)
        ConfigEngine.setRepositoryForTesting(fakeRepo(isVisible = true, isEditable = false))
        val view = mockView(visible = true, enabled = true)

        ConfigEngine.applyRules(context, screen, role, fieldId, view)

        verify(view).isEnabled = false
        verify(view).isClickable = false
    }

    // ── Disabled engine: completely untouched, matches Milestone 0 ─────

    @Test
    fun `disabled engine never touches the view at all`() = runBlocking {
        ConfigEngineFlags.setEnabledForTesting(false)
        ConfigEngine.setRepositoryForTesting(fakeRepo(isVisible = false, isEditable = false))
        val view = mockView(visible = true, enabled = true)

        ConfigEngine.applyRules(context, screen, role, fieldId, view)

        verify(view, never()).visibility = Mockito.anyInt()
        verify(view, never()).isEnabled = Mockito.anyBoolean()
    }
}
