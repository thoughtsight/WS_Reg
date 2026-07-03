package com.wsregister.ui.intake

import android.graphics.Color
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.recyclerview.widget.DiffUtil
import androidx.recyclerview.widget.ListAdapter
import androidx.recyclerview.widget.RecyclerView
import com.wsregister.data.model.JcStatus
import com.wsregister.data.model.JcSummary
import com.wsregister.databinding.ItemIntakeCardBinding
import java.text.ParseException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

class IntakeAdapter(
    private val showAllProvider: () -> Boolean,
    private val onCardClick: (JcSummary) -> Unit,
    private val onFillSection2: (JcSummary) -> Unit
) : ListAdapter<JcSummary, IntakeAdapter.VH>(DIFF) {

    inner class VH(val binding: ItemIntakeCardBinding) : RecyclerView.ViewHolder(binding.root)

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int) =
        VH(ItemIntakeCardBinding.inflate(LayoutInflater.from(parent.context), parent, false))

    override fun onBindViewHolder(holder: VH, position: Int) {
        val jc = getItem(position)
        val showAllIntakeChip = showAllProvider()
        with(holder.binding) {
            tvJcNo.text = jc.jcNo
            chipStatus.text = jc.jcStatus.replace('_', ' ')
            when (jc.jcStatus) {
                JcStatus.INTAKE_OPEN -> {
                    chipStatus.setBackgroundColor(Color.parseColor("#EF6C00"))
                    chipStatus.setTextColor(Color.WHITE)
                }
                JcStatus.JC_OPEN -> {
                    chipStatus.setBackgroundColor(Color.parseColor("#1565C0"))
                    chipStatus.setTextColor(Color.WHITE)
                }
                JcStatus.JC_CLOSED -> {
                    chipStatus.setBackgroundColor(Color.parseColor("#2E7D32"))
                    chipStatus.setTextColor(Color.WHITE)
                }
                else -> {
                    chipStatus.setBackgroundColor(Color.parseColor("#757575"))
                    chipStatus.setTextColor(Color.WHITE)
                }
            }

            tvRowPartyVehicle.text = "👤 ${jc.partyName}  |  🚗 ${jc.vehicleReg}"
            tvRowServiceModel.text = "🔧 ${jc.serviceType}  |  🚙 ${jc.modelName}"
            tvRowAdvisorTime.text = "Advisor: ${jc.advisorName}  |  🕐 ${relativeTime(jc.createdAt)}"

            val showFill = jc.jcStatus == JcStatus.INTAKE_OPEN
            val showSubmitted = showAllIntakeChip && jc.jcStatus == JcStatus.JC_OPEN
            btnFillSection2.visibility = if (showFill) View.VISIBLE else View.GONE
            tvSection2Submitted.visibility = if (showSubmitted) View.VISIBLE else View.GONE

            btnFillSection2.setOnClickListener { onFillSection2(jc) }
            cardRoot.setOnClickListener { onCardClick(jc) }
        }
    }

    companion object {
        val DIFF = object : DiffUtil.ItemCallback<JcSummary>() {
            override fun areItemsTheSame(a: JcSummary, b: JcSummary) = a.jcNo == b.jcNo
            override fun areContentsTheSame(a: JcSummary, b: JcSummary) = a == b
        }
    }
}

private fun relativeTime(raw: String): String {
    if (raw.isBlank()) return "—"
    val ms = parseToMillis(raw) ?: return raw
    val diff = System.currentTimeMillis() - ms
    val mins = TimeUnit.MILLISECONDS.toMinutes(diff)
    if (mins < 1) return "just now"
    if (mins < 60) return "${mins}m ago"
    val hrs = TimeUnit.MILLISECONDS.toHours(diff)
    if (hrs < 48) return "${hrs}h ago"
    val days = TimeUnit.MILLISECONDS.toDays(diff)
    return "${days}d ago"
}

private fun parseToMillis(raw: String): Long? {
    val tries = listOf(
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US),
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US),
        SimpleDateFormat("dd/MM/yyyy HH:mm:ss", Locale.getDefault()),
        SimpleDateFormat("dd-MMM-yyyy", Locale.getDefault()),
        SimpleDateFormat("dd/MM/yyyy", Locale.getDefault()),
        SimpleDateFormat("EEE MMM dd HH:mm:ss zzz yyyy", Locale.US)
    )
    for (fmt in tries) {
        try {
            return fmt.parse(raw)?.time
        } catch (_: ParseException) {
        }
    }
    return null
}
