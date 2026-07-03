package com.wsregister.config

import com.google.gson.annotations.SerializedName

/**
 * Wire format for action=loadConfiguration (GAS/Code.gs :: loadConfiguration_).
 *
 * Field names are declared as String? (not Boolean) for IsVisible /
 * IsMandatory / IsEditable because the Master Sheet cells may contain
 * either a literal boolean (checkbox) or the text "TRUE"/"FALSE" —
 * Gson's String adapter safely coerces both, avoiding JsonSyntaxException
 * regardless of how the admin formats the sheet cell.
 *
 * appConfig / workshops are intentionally NOT modeled yet — out of scope
 * for the Room tables introduced in Milestone 2. Adding them later is
 * additive and won't break this contract.
 */
data class LoadConfigurationResponse(
    val success: Boolean,
    val message: String? = null,
    val clientCode: String? = null,
    val configVersion: String? = null,
    val fieldMaster: List<FieldMasterDto> = emptyList(),
    val formConfiguration: List<FormConfigurationDto> = emptyList()
)

data class FieldMasterDto(
    @SerializedName("FieldID") val fieldId: String = "",
    @SerializedName("Category") val category: String = "",
    @SerializedName("Datatype") val datatype: String = "",
    @SerializedName("DefaultCaption") val defaultCaption: String = "",
    @SerializedName("Purpose") val purpose: String = ""
) {
    fun toEntity(): FieldMasterEntity = FieldMasterEntity(
        fieldId = fieldId,
        category = category,
        datatype = datatype,
        defaultCaption = defaultCaption,
        purpose = purpose
    )
}

data class FormConfigurationDto(
    @SerializedName("Screen") val screen: String = "",
    @SerializedName("Role") val role: String = "",
    @SerializedName("FieldID") val fieldId: String = "",
    @SerializedName("ClientCode") val clientCode: String = "",
    @SerializedName("IsVisible") val isVisible: String? = null,
    @SerializedName("IsMandatory") val isMandatory: String? = null,
    @SerializedName("IsEditable") val isEditable: String? = null,
    @SerializedName("CaptionOverride") val captionOverride: String = "",
    @SerializedName("ValidationRegex") val validationRegex: String = "",
    @SerializedName("DropdownSource") val dropdownSource: String = "",
    @SerializedName("DefaultValue") val defaultValue: String = ""
) {
    fun toEntity(): FormConfigurationEntity = FormConfigurationEntity(
        screen = screen,
        role = role,
        fieldId = fieldId,
        clientCode = clientCode,
        isVisible = isVisible.parseBoolOrDefault(true),
        isMandatory = isMandatory.parseBoolOrDefault(false),
        isEditable = isEditable.parseBoolOrDefault(true),
        captionOverride = captionOverride,
        validationRegex = validationRegex,
        dropdownSource = dropdownSource,
        defaultValue = defaultValue
    )
}

/** Mirrors GAS truthyCell_: blank/unrecognized values fall back to [default], never crash. */
private fun String?.parseBoolOrDefault(default: Boolean): Boolean {
    val v = this?.trim()?.uppercase() ?: return default
    return when (v) {
        "TRUE", "1", "YES" -> true
        "FALSE", "0", "NO" -> false
        else -> default
    }
}
