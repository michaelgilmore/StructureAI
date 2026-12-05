package cc.gilmore.todoai.ui.login

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import cc.gilmore.todoai.auth.ForgotPasswordFlow
import cc.gilmore.todoai.repository.AuthRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ForgotPasswordUiState(
    val username: String = "",
    val code: String = "",
    val newPassword: String = "",
    /** Null until the reset code has actually been requested; once set, this is the masked destination (e.g. "m***@gmail.com") the SDK reports it was sent to, and the screen switches from the username step to the code+new-password step. */
    val codeSentTo: String? = null,
    val isLoading: Boolean = false,
    val error: String? = null,
    val isComplete: Boolean = false,
)

/**
 * Backs [ForgotPasswordScreen]'s two steps: request a reset code, then
 * confirm it with a new password. The [ForgotPasswordFlow] handle
 * [AuthRepository.beginForgotPassword] returns is held here as a plain
 * field (not in [ForgotPasswordUiState]) — it's a one-shot SDK handle good
 * for exactly one [ForgotPasswordFlow.confirm] call, not display state.
 */
class ForgotPasswordViewModel(private val authRepository: AuthRepository) : ViewModel() {

    private val _uiState = MutableStateFlow(ForgotPasswordUiState())
    val uiState: StateFlow<ForgotPasswordUiState> = _uiState.asStateFlow()

    private var flow: ForgotPasswordFlow? = null

    fun onUsernameChange(value: String) {
        _uiState.update { it.copy(username = value, error = null) }
    }

    fun onCodeChange(value: String) {
        _uiState.update { it.copy(code = value, error = null) }
    }

    fun onNewPasswordChange(value: String) {
        _uiState.update { it.copy(newPassword = value, error = null) }
    }

    fun requestCode() {
        val username = _uiState.value.username.trim()
        if (username.isBlank()) {
            _uiState.update { it.copy(error = "Enter your username") }
            return
        }
        _uiState.update { it.copy(isLoading = true, error = null) }
        viewModelScope.launch {
            try {
                val result = authRepository.beginForgotPassword(username)
                flow = result
                _uiState.update { it.copy(isLoading = false, codeSentTo = result.destination) }
            } catch (e: Exception) {
                Log.w(TAG, "requestCode: failed for '$username'", e)
                _uiState.update { it.copy(isLoading = false, error = e.message ?: "Couldn't start password reset") }
            }
        }
    }

    fun confirmReset() {
        val state = _uiState.value
        val activeFlow = flow
        if (activeFlow == null) {
            // Shouldn't be reachable from the UI (the confirm step only
            // shows once codeSentTo is set, which only happens after
            // `flow` is assigned) — guard anyway rather than crashing.
            _uiState.update { it.copy(error = "Request a code first") }
            return
        }
        if (state.code.isBlank() || state.newPassword.isBlank()) {
            _uiState.update { it.copy(error = "Enter the code and a new password") }
            return
        }
        _uiState.update { it.copy(isLoading = true, error = null) }
        viewModelScope.launch {
            try {
                activeFlow.confirm(state.code.trim(), state.newPassword)
                _uiState.update { it.copy(isLoading = false, isComplete = true) }
            } catch (e: Exception) {
                Log.w(TAG, "confirmReset: failed", e)
                _uiState.update { it.copy(isLoading = false, error = e.message ?: "Couldn't reset password — check the code and try again") }
            }
        }
    }

    private companion object {
        const val TAG = "TodoAi.ForgotPasswordViewModel"
    }
}
