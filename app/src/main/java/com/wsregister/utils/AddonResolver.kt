package com.wsregister.utils

import com.wsregister.data.model.AddonOption

/**
 * Centralized service to manage Add-on mappings.
 * All screens must use this service for AddonID <-> AddonName resolution.
 */
object AddonResolver {

    private var cachedAddons: List<AddonOption> = emptyList()

    /** Sets the internal cache (Source of truth should be the most recently fetched Dropdowns) */
    fun setAddons(addons: List<AddonOption>) {
        cachedAddons = addons.filter { it.isActive }.sortedBy { it.displayOrder }
    }

    /** Convert a comma-separated string of Addon IDs into a comma-separated string of Addon Names */
    fun resolveNames(addonIdsStr: String?): String {
        if (addonIdsStr.isNullOrBlank()) return "—"
        if (cachedAddons.isEmpty()) return addonIdsStr // Fallback if config is unavailable

        val ids = addonIdsStr.split(",").map { it.trim() }.filter { it.isNotEmpty() }
        val names = ids.map { id ->
            cachedAddons.find { it.addonId == id }?.addonName ?: id
        }
        return names.joinToString(", ")
    }

    /** Return the sorted and active Add-on objects */
    fun getActiveAddons(): List<AddonOption> {
        return cachedAddons
    }
}
