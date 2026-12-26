package com.chronicai.nativeapp.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.chronicai.nativeapp.data.ChronicRepository
import com.chronicai.nativeapp.data.CopilotChatMessage
import com.chronicai.nativeapp.data.DashboardBundle
import com.chronicai.nativeapp.data.SessionStore
import com.chronicai.nativeapp.data.UserSession
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID

data class MainUiState(
    val session: UserSession? = null,
    val isAuthLoading: Boolean = false,
    val authError: String? = null,
    val authSuccessMsg: String? = null,
    val isRefreshing: Boolean = false,
    val bundle: DashboardBundle = DashboardBundle(),
    val isDarkTheme: Boolean? = null,
    val chatMessages: List<CopilotChatMessage> = listOf(
        CopilotChatMessage(
            id = "welcome",
            role = "assistant",
            content = "Hello! I'm your ChronicAI Clinical Copilot. Ask me about your labs, medications, or daily vitals.",
        )
    ),
    val isCopilotTyping: Boolean = false,
    val copilotDepth: String = "plain",
    val copilotLanguage: String = "en",
    val ocrResultMessage: String? = null,
    val isUploadingOcr: Boolean = false,
    val statusMessage: String? = null,
)

class MainViewModel(app: Application) : AndroidViewModel(app) {
    private val store = SessionStore(app)
    private val repo = ChronicRepository()

    private val _state = MutableStateFlow(MainUiState(session = store.getSession()))
    val state: StateFlow<MainUiState> = _state.asStateFlow()

    init {
        if (_state.value.session != null) {
            refreshDashboard()
        }
    }

    fun toggleTheme() {
        _state.update { curr ->
            val next = !(curr.isDarkTheme ?: false)
            curr.copy(isDarkTheme = next)
        }
    }

    fun clearStatusMessage() {
        _state.update { it.copy(statusMessage = null, authError = null, authSuccessMsg = null, ocrResultMessage = null) }
    }

    fun signIn(email: String, password: String) {
        if (email.isBlank() || password.isBlank()) {
            _state.update { it.copy(authError = "Please enter both email and password.") }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(isAuthLoading = true, authError = null, authSuccessMsg = null) }
            repo.signIn(email, password).fold(
                onSuccess = { session ->
                    store.saveSession(session)
                    _state.update { it.copy(session = session, isAuthLoading = false) }
                    refreshDashboard()
                },
                onFailure = { err ->
                    _state.update { it.copy(isAuthLoading = false, authError = err.message ?: "Sign in failed") }
                },
            )
        }
    }

    fun signUp(email: String, password: String, fullName: String) {
        if (email.isBlank() || password.length < 6 || fullName.isBlank()) {
            _state.update { it.copy(authError = "Enter your name, valid email, and password (6+ chars).") }
            return
        }
        viewModelScope.launch {
            _state.update { it.copy(isAuthLoading = true, authError = null, authSuccessMsg = null) }
            repo.signUp(email, password, fullName).fold(
                onSuccess = { msg ->
                    _state.update { it.copy(isAuthLoading = false, authSuccessMsg = msg) }
                },
                onFailure = { err ->
                    _state.update { it.copy(isAuthLoading = false, authError = err.message ?: "Sign up failed") }
                },
            )
        }
    }

    fun signOut() {
        store.clear()
        _state.value = MainUiState(session = null)
    }

    fun refreshDashboard() {
        val session = _state.value.session ?: return
        viewModelScope.launch {
            _state.update { it.copy(isRefreshing = true) }
            val result = repo.fetchDashboardBundle(session.userId, session.accessToken)
            if (result.isFailure && result.exceptionOrNull() is SecurityException && session.refreshToken.isNotBlank()) {
                val refreshed = repo.refreshSession(session.refreshToken).getOrNull()
                if (refreshed != null) {
                    store.saveSession(refreshed)
                    _state.update { it.copy(session = refreshed) }
                    repo.fetchDashboardBundle(refreshed.userId, refreshed.accessToken).onSuccess { bundle ->
                        _state.update { it.copy(bundle = bundle, isRefreshing = false) }
                    }.onFailure {
                        _state.update { it.copy(isRefreshing = false) }
                    }
                    return@launch
                } else {
                    signOut()
                    return@launch
                }
            }
            result.onSuccess { bundle ->
                _state.update { it.copy(bundle = bundle, isRefreshing = false) }
            }.onFailure {
                _state.update { it.copy(isRefreshing = false) }
            }
        }
    }

    fun toggleMedication(medId: String) {
        val session = _state.value.session ?: return
        val currentlyTaken = _state.value.bundle.takenMedIdsToday.contains(medId)
        val markTaken = !currentlyTaken

        // Optimistic UI update for instant 120fps feel
        _state.update { curr ->
            val updatedSet = if (markTaken) {
                curr.bundle.takenMedIdsToday + medId
            } else {
                curr.bundle.takenMedIdsToday - medId
            }
            curr.copy(bundle = curr.bundle.copy(takenMedIdsToday = updatedSet))
        }

        viewModelScope.launch {
            repo.toggleMedicationTaken(session.userId, session.accessToken, medId, markTaken)
                .onFailure {
                    refreshDashboard()
                }
        }
    }

    fun logVital(metricType: String, displayName: String, primary: Double, secondary: Double?, unit: String) {
        val session = _state.value.session ?: return
        viewModelScope.launch {
            repo.logVital(session.userId, session.accessToken, metricType, displayName, primary, secondary, unit)
                .onSuccess {
                    _state.update { it.copy(statusMessage = "$displayName logged!") }
                    refreshDashboard()
                }
                .onFailure { err ->
                    _state.update { it.copy(statusMessage = err.message ?: "Failed to log vital") }
                }
        }
    }

    fun markNotificationRead(id: String) {
        val session = _state.value.session ?: return
        _state.update { curr ->
            val updated = curr.bundle.notifications.map { n ->
                if (n.id == id) n.copy(isRead = true) else n
            }
            curr.copy(bundle = curr.bundle.copy(notifications = updated))
        }
        viewModelScope.launch {
            repo.markNotificationRead(session.accessToken, id)
        }
    }

    fun setCopilotDepth(depth: String) {
        _state.update { it.copy(copilotDepth = depth) }
    }

    fun setCopilotLanguage(lang: String) {
        _state.update { it.copy(copilotLanguage = lang) }
    }

    fun sendCopilotMessage(query: String) {
        val session = _state.value.session ?: return
        val trimmed = query.trim()
        if (trimmed.isEmpty() || _state.value.isCopilotTyping) return

        val userMsg = CopilotChatMessage(id = UUID.randomUUID().toString(), role = "user", content = trimmed)
        val historySnapshot = _state.value.chatMessages
        _state.update { it.copy(chatMessages = it.chatMessages + userMsg, isCopilotTyping = true) }

        viewModelScope.launch {
            repo.askCopilot(
                userId = session.userId,
                query = trimmed,
                history = historySnapshot,
                depth = _state.value.copilotDepth,
                language = _state.value.copilotLanguage,
            ).fold(
                onSuccess = { (answer, isEmergency) ->
                    val aiMsg = CopilotChatMessage(
                        id = UUID.randomUUID().toString(),
                        role = "assistant",
                        content = answer,
                        isEmergency = isEmergency,
                    )
                    _state.update { it.copy(chatMessages = it.chatMessages + aiMsg, isCopilotTyping = false) }
                    refreshDashboard()
                },
                onFailure = { err ->
                    val errMsg = CopilotChatMessage(
                        id = UUID.randomUUID().toString(),
                        role = "assistant",
                        content = "Could not reach Clinical Copilot: ${err.message ?: "Network error"}",
                    )
                    _state.update { it.copy(chatMessages = it.chatMessages + errMsg, isCopilotTyping = false) }
                },
            )
        }
    }

    fun uploadAndAnalyzeDocument(bytes: ByteArray, mimeType: String, fileName: String) {
        val session = _state.value.session ?: return
        viewModelScope.launch {
            _state.update { it.copy(isUploadingOcr = true, ocrResultMessage = null) }
            repo.analyzeDocumentBase64(session.userId, session.accessToken, bytes, mimeType, fileName).fold(
                onSuccess = { summary ->
                    _state.update {
                        it.copy(
                            isUploadingOcr = false,
                            ocrResultMessage = "Analyzed: $summary",
                        )
                    }
                    refreshDashboard()
                },
                onFailure = { err ->
                    _state.update {
                        it.copy(
                            isUploadingOcr = false,
                            ocrResultMessage = "Upload/OCR error: ${err.message}",
                        )
                    }
                },
            )
        }
    }
}
