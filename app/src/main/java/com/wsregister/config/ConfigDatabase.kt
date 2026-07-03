package com.wsregister.config

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

/**
 * Local cache of Master Sheet configuration (FieldMaster / FormConfiguration).
 *
 * IMPORTANT (Milestone 0 contract): this database is an ENHANCEMENT LAYER.
 * Nothing in the app currently reads from or writes to it — it is created
 * here purely as infrastructure for Milestones 3-7. Its presence/absence
 * has zero effect on login or the existing Job Card flows.
 */
@Database(
    entities = [FieldMasterEntity::class, FormConfigurationEntity::class],
    version = 1,
    exportSchema = false
)
abstract class ConfigDatabase : RoomDatabase() {

    abstract fun configDao(): ConfigDao

    companion object {
        private const val DB_NAME = "ws_config.db"

        @Volatile
        private var instance: ConfigDatabase? = null

        fun getInstance(context: Context): ConfigDatabase =
            instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    ConfigDatabase::class.java,
                    DB_NAME
                )
                    // Configuration cache only — safe to rebuild from the
                    // server on schema bump rather than write a migration.
                    .fallbackToDestructiveMigration()
                    .build()
                    .also { instance = it }
            }
    }
}
