package com.wsregister.utils

import android.view.LayoutInflater
import android.view.ViewGroup
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import com.google.android.material.chip.Chip
import com.wsregister.R
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * Reusable date filter: default today (yyyy-MM-dd), tap opens [android.app.DatePickerDialog],
 * "All dates" clears filter ([filterDate] null for API).
 */
fun AppCompatActivity.setupDateFilter(
    container: ViewGroup,
    onDateChanged: (String?) -> Unit
): DateFilterController {
    container.removeAllViews()
    val root = LayoutInflater.from(this).inflate(R.layout.layout_date_filter_bar, container, false)
    container.addView(root)
    val tv = root.findViewById<TextView>(R.id.tvDateFilter)
    val chip = root.findViewById<Chip>(R.id.chipAllDates)
    return DateFilterController(this, tv, chip, onDateChanged)
}

class DateFilterController(
    private val activity: AppCompatActivity,
    private val tv: TextView,
    private val chip: Chip,
    private val onDateChanged: (String?) -> Unit
) {
    private val ymdFmt = SimpleDateFormat("yyyy-MM-dd", Locale.getDefault())
    private val displayFmt = SimpleDateFormat("dd-MMM-yyyy", Locale.getDefault())

    /** null = all dates */
    var filterYmd: String? = ymdFmt.format(Date())
        private set

    init {
        refreshUi()
        tv.setOnClickListener { openPicker() }
        chip.setOnClickListener {
            filterYmd = null
            refreshUi()
            onDateChanged(null)
        }
    }

    fun resetToToday() {
        filterYmd = ymdFmt.format(Date())
        refreshUi()
        onDateChanged(filterYmd)
    }

    private fun refreshUi() {
        val v = filterYmd
        tv.text = if (v == null) {
            "📅 All dates"
        } else {
            val d = runCatching { ymdFmt.parse(v) }.getOrNull() ?: Date()
            "📅 ${displayFmt.format(d)}"
        }
        chip.isChecked = filterYmd == null
    }

    private fun openPicker() {
        val cal = Calendar.getInstance()
        filterYmd?.let { cur ->
            runCatching { ymdFmt.parse(cur) }.getOrNull()?.let { cal.time = it }
        }
        android.app.DatePickerDialog(
            activity,
            { _, y, m, d ->
                cal.set(y, m, d)
                filterYmd = ymdFmt.format(cal.time)
                refreshUi()
                onDateChanged(filterYmd)
            },
            cal.get(Calendar.YEAR),
            cal.get(Calendar.MONTH),
            cal.get(Calendar.DAY_OF_MONTH)
        ).show()
    }
}
