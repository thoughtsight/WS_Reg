package com.wsregister.ui.report

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.wsregister.data.model.UnpaidItem
import com.wsregister.databinding.ItemUnpaidRowBinding
import com.wsregister.utils.toCurrency

class UnpaidAdapter(
    private val isAdmin: Boolean,
    private val onCancelClick: (UnpaidItem) -> Unit
) : ListAdapter<UnpaidItem, UnpaidAdapter.VH>(DIFF) {

    inner class VH(val binding: ItemUnpaidRowBinding) : RecyclerView.ViewHolder(binding.root)

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
        VH(ItemUnpaidRowBinding.inflate(LayoutInflater.from(parent.context), parent, false))

    override fun onBindViewHolder(holder: VH, position: Int) {
        val item = getItem(position)
        with(holder.binding) {
            tvJcNo.text = item.jcNo
            tvCustomer.text = item.customer
            tvVehicle.text = item.vehicleReg
            tvDays.text = "${item.daysOutstanding}d"
            tvInvoice.text = "Inv: ${item.invoiceAmount.toCurrency()}"
            tvCollected.text = "Paid: ${item.collectedAmount.toCurrency()}"
            tvBalance.text = "Due: ${item.balance.toCurrency()}"

            if (isAdmin) {
                btnCancelJc.visibility = View.VISIBLE
                btnCancelJc.setOnClickListener { onCancelClick(item) }
            } else {
                btnCancelJc.visibility = View.GONE
            }
        }
    }

    companion object {
        val DIFF = object : DiffUtil.ItemCallback<UnpaidItem>() {
            override fun areItemsTheSame(a: UnpaidItem, b: UnpaidItem) = a.jcNo == b.jcNo
            override fun areContentsTheSame(a: UnpaidItem, b: UnpaidItem) = a == b
        }
    }
}
