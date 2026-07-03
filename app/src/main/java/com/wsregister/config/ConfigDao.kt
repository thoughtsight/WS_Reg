package com.wsregister.config

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction

/**
 * Read/write access to the locally cached Master Sheet configuration.
 * Consumed by the future ConfigEngine (Milestone 4) — not wired into
 * any Activity yet. All methods are suspend to be called from
 * coroutines (consistent with the rest of the app's networking layer).
 */
@Dao
interface ConfigDao {

    // ── FieldMaster ──────────────────────────────────────────────

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertFieldMaster(items: List<FieldMasterEntity>)

    @Query("DELETE FROM field_master")
    suspend fun clearFieldMaster()

    @Transaction
    suspend fun replaceFieldMaster(items: List<FieldMasterEntity>) {
        clearFieldMaster()
        insertFieldMaster(items)
    }

    @Query("SELECT * FROM field_master")
    suspend fun getAllFieldMaster(): List<FieldMasterEntity>

    @Query("SELECT * FROM field_master WHERE fieldId = :fieldId LIMIT 1")
    suspend fun getFieldMaster(fieldId: String): FieldMasterEntity?

    // ── FormConfiguration ────────────────────────────────────────

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertFormConfiguration(items: List<FormConfigurationEntity>)

    @Query("DELETE FROM form_configuration")
    suspend fun clearFormConfiguration()

    @Transaction
    suspend fun replaceFormConfiguration(items: List<FormConfigurationEntity>) {
        clearFormConfiguration()
        insertFormConfiguration(items)
    }

    @Query("SELECT * FROM form_configuration")
    suspend fun getAllFormConfiguration(): List<FormConfigurationEntity>

    @Query(
        "SELECT * FROM form_configuration WHERE screen = :screen AND role = :role"
    )
    suspend fun getRulesForScreen(screen: String, role: String): List<FormConfigurationEntity>

    @Query(
        "SELECT * FROM form_configuration WHERE screen = :screen AND role = :role AND fieldId = :fieldId LIMIT 1"
    )
    suspend fun getRule(screen: String, role: String, fieldId: String): FormConfigurationEntity?

    // ── Full reset (used when reloading configuration end-to-end) ──

    @Transaction
    suspend fun replaceAll(
        fieldMaster: List<FieldMasterEntity>,
        formConfiguration: List<FormConfigurationEntity>
    ) {
        replaceFieldMaster(fieldMaster)
        replaceFormConfiguration(formConfiguration)
    }
}
