package com.wsregister.ui.dashboard

import android.graphics.Color
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.wsregister.data.model.JcStatus
import com.wsregister.data.model.JcSummary
import com.wsregister.databinding.ItemJcCardBinding
import com.wsregister.databinding.ItemJcTableRowBinding
import com.wsregister.utils.toCurrency

// ── Card Adapter ──────────────────────────────────────────────

class JcCardAdapter(private val onClick: (JcSummary) -> Unit) :
    ListAdapter<JcSummary, JcCardAdapter.VH>(DIFF) {

    inner class VH(val binding: ItemJcCardBinding) : RecyclerView.ViewHolder(binding.root)

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
        VH(ItemJcCardBinding.inflate(LayoutInflater.from(parent.context), parent, false))

    override fun onBindViewHolder(holder: VH, position: Int) {
        val jc = getItem(position)
        with(holder.binding) {
            tvJcNo.text       = jc.jcNo
            tvPartyName.text  = jc.partyName
            tvVehicle.text    = jc.vehicleReg
            tvService.text    = jc.serviceType
            tvModel.text      = jc.modelName
            tvEstimate.text   = jc.totalEstimate.toCurrency()
            tvAdvisor.text    = jc.advisorName
            tvDmsJc.text      = if (jc.dmsJcNo.isEmpty()) "DMS: —" else "DMS: ${jc.dmsJcNo}"
            tvTechnician.text = if (jc.technician.isEmpty()) "Tech: —" else "Tech: ${jc.technician}"

            val isClosed = jc.jcStatus == JcStatus.JC_CLOSED || jc.jcStatus == "CLOSED"
            val isIntake = jc.jcStatus == JcStatus.INTAKE_OPEN || jc.jcStatus == "OPEN"
            val isJcOpen = jc.jcStatus == JcStatus.JC_OPEN
            chipStatus.text = when {
                isClosed -> "CLOSED"
                isJcOpen -> "JC OPEN"
                isIntake -> "INTAKE"
                else -> jc.jcStatus
            }
            chipStatus.setChipBackgroundColorResource(
                when {
                    isClosed -> com.google.android.material.R.color.design_default_color_secondary
                    isJcOpen -> com.google.android.material.R.color.design_default_color_primary_variant
                    else -> com.google.android.material.R.color.design_default_color_error
                }
            )

            // Pending reason badge
            if (jc.pendingReason.isNotEmpty() && !isClosed) {
                tvPending.visibility = View.VISIBLE
                tvPending.text = "⚠ ${jc.pendingReason}"
            } else {
                tvPending.visibility = View.GONE
            }

            // Final inspection
            tvFinalInspection.visibility = if (isClosed) View.VISIBLE else View.GONE
            tvFinalInspection.text = "✓ Final Inspection: OK"

            root.setOnClickListener { onClick(jc) }
        }
    }

    companion object {
        val DIFF = object : DiffUtil.ItemCallback<JcSummary>() {
            override fun areItemsTheSame(a: JcSummary, b: JcSummary) = a.jcNo == b.jcNo
            override fun areContentsTheSame(a: JcSummary, b: JcSummary) = a == b
        }
    }
}

// ── Table Adapter ─────────────────────────────────────────────

class JcTableAdapter(private val onClick: (JcSummary) -> Unit) :
    ListAdapter<JcSummary, JcTableAdapter.VH>(DIFF) {

    inner class VH(val binding: ItemJcTableRowBinding) : RecyclerView.ViewHolder(binding.root)

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
        VH(ItemJcTableRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

    override fun onBindViewHolder(holder: VH, position: Int) {
        val jc = getItem(position)
        with(holder.binding) {
            tvColJcNo.text      = jc.jcNo
            tvColParty.text     = jc.partyName
            tvColVehicle.text   = jc.vehicleReg
            tvColService.text   = jc.serviceType
            tvColEstimate.text  = jc.totalEstimate.toCurrency()
            tvColStatus.text    = jc.jcStatus
            val closed = jc.jcStatus == JcStatus.JC_CLOSED || jc.jcStatus == "CLOSED"
            tvColStatus.setTextColor(if (closed) Color.parseColor("#2E7D32") else Color.parseColor("#C62828"))
            root.setOnClickListener { onClick(jc) }
        }
    }

    companion object {
        val DIFF = object : DiffUtil.ItemCallback<JcSummary>() {
            override fun areItemsTheSame(a: JcSummary, b: JcSummary) = a.jcNo == b.jcNo
            override fun areContentsTheSame(a: JcSummary, b: JcSummary) = a == b
        }
    }
}
