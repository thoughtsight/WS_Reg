package com.wsregister.config

import androidx.room.Entity
import androidx.room.PrimaryKey

/**
 * Mirrors the Master Sheet 'FieldMaster' tab exactly:
 * FieldID, Category, Datatype, DefaultCaption, Purpose
 *
 * Platform-wide field catalog — not client-specific. See
 * `loadConfiguration_`/`readSheetAsObjects_` in GAS/Code.gs.
 */
@Entity(tableName = "field_master")
data class FieldMasterEntity(
    @PrimaryKey
    val fieldId: String,
    val category: String = "",
    val datatype: String = "",
    val defaultCaption: String = "",
    val purpose: String = ""
)

/**
 * Mirrors the Master Sheet 'FormConfiguration' tab, already merged
 * server-side (DEFAULT + client-specific override applied by
 * `mergeFormConfiguration_` in GAS/Code.gs) before it ever reaches
 * Android — so one row per (screen, role, fieldId) is expected here.
 *
 * Composite primary key mirrors the GAS merge key:
 * Screen|Role|FieldID
 */
@Entity(tableName = "form_configuration", primaryKeys = ["screen", "role", "fieldId"])
data class FormConfigurationEntity(
    val screen: String,
    val role: String,
    val fieldId: String,
    val clientCode: String = "",
    val isVisible: Boolean = true,
    val isMandatory: Boolean = false,
    val isEditable: Boolean = true,
    val captionOverride: String = "",
    val validationRegex: String = "",
    val dropdownSource: String = "",
    val defaultValue: String = ""
)
