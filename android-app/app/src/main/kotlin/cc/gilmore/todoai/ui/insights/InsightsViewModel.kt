package cc.gilmore.todoai.ui.insights

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import cc.gilmore.todoai.data.remote.dto.StatsResponseDto
import cc.gilmore.todoai.repository.StatsRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class InsightsUiState(
    val isLoading: Boolean = true,
    val stats: StatsResponseDto? = null,
    val error: String? = null,
)

/**
 * Backs InsightsScreen — a plain `GET /stats` on open (see
 * StatsRepository's doc comment on why there's no local cache), refreshed
 * again on [refresh] (pull-to-refresh / the toolbar action) rather than
 * kept live, since nothing here needs to update while the screen is open.
 */
class InsightsViewModel(private val repository: StatsRepository) : ViewModel() {

    private val _uiState = MutableStateFlow(InsightsUiState())
    val uiState: StateFlow<InsightsUiState> = _uiState.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            repository.getStats()
                .onSuccess { stats -> _uiState.update { it.copy(isLoading = false, stats = stats) } }
                .onFailure { e -> _uiState.update { it.copy(isLoading = false, error = e.message ?: "Couldn't load insights") } }
        }
    }
}
