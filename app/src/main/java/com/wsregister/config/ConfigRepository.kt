package com.wsregister.config

import android.content.Context
import android.util.Log

/**
 * Domain-level abstraction sitting between [ConfigEngine] and the actual
 * configuration storage (Room, Milestone 2).
 *
 * ConfigEngine talks ONLY to this interface — never to ConfigDao /
 * ConfigDatabase / *Entity directly. Room is an implementation detail
 * hidden behind [RoomConfigRepository]; swapping it for another cache
 * later (DataStore, in-memory map, etc.) requires a new implementation
 * of this interface only, with zero changes to ConfigEngine or any
 * Activity that calls it.
 *
 * Architecture:
 *   Activity -> ConfigEngine -> ConfigRepository -> Room DAO
 */
interface ConfigRepository {
    suspend fun getRule(screen: String, role: String, fieldId: String): FieldRule?
    suspend fun getRulesForScreen(screen: String, role: String): List<FieldRule>
    suspend fun getFieldMeta(fieldId: String): FieldMeta?
}

/**
 * Plain domain model exposed to ConfigEngine — deliberately independent
 * of Room annotations so ConfigEngine never depends on a persistence
 * framework type.
 */
data class FieldRule(
    val screen: String,
    val role: String,
    val fieldId: String,
    val isVisible: Boolean,
    val isMandatory: Boolean,
    val isEditable: Boolean,
    val captionOverride: String,
    val validationRegex: String,
    val dropdownSource: String,
    val defaultValue: String
)

/** Plain domain model mirroring FieldMaster, independent of Room. */
data class FieldMeta(
    val fieldId: String,
    val category: String,
    val datatype: String,
    val defaultCaption: String,
    val purpose: String
)

/**
 * Default, Room-backed implementation. This is the ONLY class in the
 * Configuration Engine package allowed to reference ConfigDao /
 * ConfigDatabase / *Entity.
 *
 * Every method fails safe: any Room exception is caught and logged,
 * returning null/empty rather than throwing, so ConfigEngine never
 * needs to know about storage-layer failure modes.
 */
class RoomConfigRepository(context: Context) : ConfigRepository {

    private val dao = ConfigDatabase.getInstance(context.applicationContext).configDao()

    override suspend fun getRule(screen: String, role: String, fieldId: String): FieldRule? =
        runCatching { dao.getRule(screen, role, fieldId)?.toDomain() }
            .onFailure { Log.w(TAG, "getRule failed (non-fatal): ${it.message}") }
            .getOrNull()

    override suspend fun getRulesForScreen(screen: String, role: String): List<FieldRule> =
        runCatching { dao.getRulesForScreen(screen, role).map { it.toDomain() } }
            .onFailure { Log.w(TAG, "getRulesForScreen failed (non-fatal): ${it.message}") }
            .getOrDefault(emptyList())

    override suspend fun getFieldMeta(fieldId: String): FieldMeta? =
        runCatching { dao.getFieldMaster(fieldId)?.toDomain() }
            .onFailure { Log.w(TAG, "getFieldMeta failed (non-fatal): ${it.message}") }
            .getOrNull()

    companion object {
        private const val TAG = "ConfigRepository"
    }
}

private fun FormConfigurationEntity.toDomain() = FieldRule(
    screen = screen,
    role = role,
    fieldId = fieldId,
    isVisible = isVisible,
    isMandatory = isMandatory,
    isEditable = isEditable,
    captionOverride = captionOverride,
    validationRegex = validationRegex,
    dropdownSource = dropdownSource,
    defaultValue = defaultValue
)

private fun FieldMasterEntity.toDomain() = FieldMeta(
    fieldId = fieldId,
    category = category,
    datatype = datatype,
    defaultCaption = defaultCaption,
    purpose = purpose
)
