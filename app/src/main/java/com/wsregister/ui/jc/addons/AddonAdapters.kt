package com.wsregister.ui.jc.addons

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.recyclerview.widget.RecyclerView
import com.google.android.flexbox.FlexDirection
import com.google.android.flexbox.FlexWrap
import com.google.android.flexbox.FlexboxLayoutManager
import com.google.android.flexbox.JustifyContent
import com.google.android.material.chip.Chip
import com.wsregister.R
import com.wsregister.data.model.AddonOption

class AddonCategoryAdapter(
    private val groupedAddons: Map<String, List<AddonOption>>,
    private val selectedAddonIds: MutableSet<String>,
    private val isEditable: Boolean
) : RecyclerView.Adapter<AddonCategoryAdapter.CategoryViewHolder>() {

    private val categories = groupedAddons.keys.toList()

    inner class CategoryViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val tvCategoryName: TextView = view.findViewById(R.id.tvCategoryName)
        val rvChips: RecyclerView = view.findViewById(R.id.rvChips)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): CategoryViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_category_header, parent, false)
        return CategoryViewHolder(view)
    }

    override fun onBindViewHolder(holder: CategoryViewHolder, position: Int) {
        val category = categories[position]
        holder.tvCategoryName.text = category
        holder.tvCategoryName.visibility = if (category.isEmpty()) View.GONE else View.VISIBLE

        val addons = groupedAddons[category] ?: emptyList()
        val flexboxLayoutManager = FlexboxLayoutManager(holder.itemView.context).apply {
            flexDirection = FlexDirection.ROW
            justifyContent = JustifyContent.FLEX_START
            flexWrap = FlexWrap.WRAP
        }
        holder.rvChips.layoutManager = flexboxLayoutManager
        holder.rvChips.adapter = AddonChipAdapter(addons, selectedAddonIds, isEditable)
    }

    override fun getItemCount(): Int = categories.size
}

class AddonChipAdapter(
    private val addons: List<AddonOption>,
    private val selectedAddonIds: MutableSet<String>,
    private val isEditable: Boolean
) : RecyclerView.Adapter<AddonChipAdapter.ChipViewHolder>() {

    inner class ChipViewHolder(view: View) : RecyclerView.ViewHolder(view) {
        val chipAddon: Chip = view.findViewById(R.id.chipAddon)
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ChipViewHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_addon_chip, parent, false)
        return ChipViewHolder(view)
    }

    override fun onBindViewHolder(holder: ChipViewHolder, position: Int) {
        val addon = addons[position]
        holder.chipAddon.text = addon.addonName
        holder.chipAddon.isChecked = selectedAddonIds.contains(addon.addonId)
        holder.chipAddon.isEnabled = isEditable

        holder.chipAddon.setOnCheckedChangeListener(null)
        holder.chipAddon.setOnCheckedChangeListener { _, isChecked ->
            if (isChecked) {
                selectedAddonIds.add(addon.addonId)
            } else {
                selectedAddonIds.remove(addon.addonId)
            }
        }
    }

    override fun getItemCount(): Int = addons.size
}
