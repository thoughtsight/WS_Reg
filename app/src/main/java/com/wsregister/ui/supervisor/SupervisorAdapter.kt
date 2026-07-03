package com.wsregister.ui.supervisor

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.wsregister.data.model.JcSummary
import com.wsregister.databinding.ItemSupervisorCardBinding

class SupervisorAdapter(
    private val onFinalInspectionClick: (JcSummary) -> Unit
) : ListAdapter<JcSummary, SupervisorAdapter.ViewHolder>(DiffCallback()) {

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ViewHolder {
        val binding = ItemSupervisorCardBinding.inflate(
            LayoutInflater.from(parent.context), parent, false
        )
        return ViewHolder(binding)
    }

    override fun onBindViewHolder(holder: ViewHolder, position: Int) {
        holder.bind(getItem(position))
    }

    inner class ViewHolder(private val binding: ItemSupervisorCardBinding) : 
        RecyclerView.ViewHolder(binding.root) {

        fun bind(jc: JcSummary) {
            binding.tvJcNo.text = jc.jcNo
            binding.tvCustomerName.text = jc.partyName
            binding.tvVehicleReg.text = "| ${jc.vehicleReg}"
            binding.tvServiceType.text = jc.serviceType
            binding.tvModelName.text = "| ${jc.modelName}"
            binding.tvTechnician.text = "Technician: ${jc.technician}"
            binding.tvDmsJcNo.text = "DMS JC: ${jc.dmsJcNo}"
            binding.tvAdvisor.text = "Advisor: ${jc.advisorName}"
            binding.tvFloorSupervisor.visibility = View.GONE
            binding.tvTotalEstimate.text = "Total Estimate: ₹${jc.totalEstimate}"

            // Configure status chip
            if (jc.jcStatus == "JC_OPEN") {
                binding.tvStatus.text = "JC OPEN"
                binding.tvStatus.setBackgroundResource(com.wsregister.R.drawable.bg_chip_blue)
            } else {
                binding.tvStatus.text = "JC CLOSED"
                binding.tvStatus.setBackgroundResource(com.wsregister.R.drawable.bg_chip_green)
            }

            // Configure action area
            if (jc.jcStatus == "JC_OPEN") {
                binding.btnMarkFinalInspection.visibility = View.VISIBLE
                binding.tvClosedInfo.visibility = View.GONE
                binding.btnMarkFinalInspection.setOnClickListener {
                    onFinalInspectionClick(jc)
                }
            } else {
                binding.btnMarkFinalInspection.visibility = View.GONE
                binding.tvClosedInfo.visibility = View.VISIBLE
                binding.tvClosedInfo.text = "Closed after Final Inspection"
            }
        }
    }

    private class DiffCallback : DiffUtil.ItemCallback<JcSummary>() {
        override fun areItemsTheSame(oldItem: JcSummary, newItem: JcSummary): Boolean {
            return oldItem.jcNo == newItem.jcNo
        }

        override fun areContentsTheSame(oldItem: JcSummary, newItem: JcSummary): Boolean {
            return oldItem == newItem
        }
    }
}
