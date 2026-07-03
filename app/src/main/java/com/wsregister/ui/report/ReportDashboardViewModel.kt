package com.wsregister.ui.report

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.wsregister.data.api.WsRepository
import com.wsregister.data.model.DashboardResponse
import com.wsregister.data.model.GenericResponse
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

sealed class DashboardUiState {
    object Idle : DashboardUiState()
    object Loading : DashboardUiState()
    data class Success(val data: DashboardResponse) : DashboardUiState()
    data class Error(val message: String) : DashboardUiState()
}

sealed class CancelJcState {
    object Idle : CancelJcState()
    object Loading : CancelJcState()
    data class Success(val message: String) : CancelJcState()
    data class Error(val message: String) : CancelJcState()
}

class ReportDashboardViewModel : ViewModel() {

    private val repo = WsRepository()

    private val _uiState = MutableStateFlow<DashboardUiState>(DashboardUiState.Idle)
    val uiState: StateFlow<DashboardUiState> = _uiState.asStateFlow()

    private val _cancelState = MutableStateFlow<CancelJcState>(CancelJcState.Idle)
    val cancelState: StateFlow<CancelJcState> = _cancelState.asStateFlow()

    // In-memory cache: avoid refetching on config change / screen reopen
    private var lastDeviceId: String? = null
    private var lastFromDate: String? = null
    private var lastToDate: String? = null
    private var cachedResponse: DashboardResponse? = null

    fun loadDashboard(deviceId: String, fromDate: String, toDate: String, forceRefresh: Boolean = false) {
        // Skip if same params and we have cached data (unless force refresh)
        if (!forceRefresh &&
            deviceId == lastDeviceId &&
            fromDate == lastFromDate &&
            toDate == lastToDate &&
            cachedResponse != null
        ) {
            _uiState.value = DashboardUiState.Success(cachedResponse!!)
            return
        }

        _uiState.value = DashboardUiState.Loading
        viewModelScope.launch {
            val result = repo.getDashboardData(deviceId, fromDate, toDate)
            result.onSuccess { response ->
                if (response.success) {
                    lastDeviceId = deviceId
                    lastFromDate = fromDate
                    lastToDate = toDate
                    cachedResponse = response
                    _uiState.value = DashboardUiState.Success(response)
                } else {
                    _uiState.value = DashboardUiState.Error(response.message ?: "Failed to load dashboard")
                }
            }
            result.onFailure { error ->
                _uiState.value = DashboardUiState.Error("Network error: ${error.message}")
            }
        }
    }

    fun cancelJobCard(deviceId: String, clientCode: String, jcNo: String, reason: String) {
        _cancelState.value = CancelJcState.Loading
        viewModelScope.launch {
            val result = repo.cancelJobCard(deviceId, clientCode, jcNo, reason)
            result.onSuccess { response ->
                if (response.success) {
                    _cancelState.value = CancelJcState.Success(response.message ?: "JC cancelled")
                    // Invalidate cache so next load is fresh
                    cachedResponse = null
                } else {
                    _cancelState.value = CancelJcState.Error(response.message ?: "Cancel failed")
                }
            }
            result.onFailure { error ->
                _cancelState.value = CancelJcState.Error("Network error: ${error.message}")
            }
        }
    }

    fun resetCancelState() {
        _cancelState.value = CancelJcState.Idle
    }
}
