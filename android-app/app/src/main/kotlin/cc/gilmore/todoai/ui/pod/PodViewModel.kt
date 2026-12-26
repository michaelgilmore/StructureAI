package cc.gilmore.todoai.ui.pod

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import cc.gilmore.todoai.connectivity.ConnectivityObserver
import cc.gilmore.todoai.data.local.TodoEntity
import cc.gilmore.todoai.data.local.VoiceLaunchPreferenceStore
import cc.gilmore.todoai.model.Priority
import cc.gilmore.todoai.model.TodoStatus
import cc.gilmore.todoai.repository.TodoRepository
import cc.gilmore.todoai.util.DateUtils
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.LocalDate

/**
 * "Plan Of the Day" — every OPEN todo whose dueDate is today or earlier,
 * split into Overdue / Due today, read live from the same Room cache
 * `TodoListViewModel` uses (`TodoRepository.observeTodos()`) rather than a
 * separate query — no new DAO method needed, just a different filter over
 * the same stream. A todo with no due date never appears here, same as it
 * never appears on any date-based view elsewhere in this app.
 *
 * `LocalDate.now()` is evaluated fresh on every `todos` emission, not once
 * — but if nothing else changes between 11:59pm and 12:01am, this screen
 * won't itself re-derive at the stroke of midnight (nothing re-emits the
 * underlying Flow just because the clock ticked). A pull-to-refresh
 * (`refresh()`, same as TodoListViewModel's) or any local edit re-triggers
 * it, so this is a minor rough edge, not a full-on inconsistency.
 *
 * Each section's own `sortIndex` (if any row in it has one) wins over the
 * date-based ordering below — see TodoEntity.sortIndex's doc comment. A
 * row with no `sortIndex` yet (`null`) always sorts after every row that
 * has one, and ties among `null` rows fall back to this screen's original
 * date-based ordering, so a section nobody has ever manually reordered
 * looks exactly like it did before this feature existed, and a freshly
 * added todo lands at the end of an already-reordered section rather than
 * jumping into the middle of it.
 */
class PodViewModel(
    private val repository: TodoRepository,
    connectivityObserver: ConnectivityObserver,
    private val voiceLaunchPreferenceStore: VoiceLaunchPreferenceStore,
) : ViewModel() {

    val uiState: StateFlow<PodUiState> = repository.observeTodos()
        .map { all ->
            val today = LocalDate.now()
            val open = all.filter { it.status == TodoStatus.OPEN }
            val overdue = open
                .filter { todo -> DateUtils.parseDueDate(todo.dueDate)?.isBefore(today) == true }
                .sortedWith(
                    compareBy<TodoEntity> { it.sortIndex == null }
                        .thenBy { it.sortIndex }
                        .thenBy { DateUtils.parseDueDate(it.dueDate) }
                        .thenByDescending { it.createdAt },
                )
            val dueToday = open
                .filter { todo -> DateUtils.parseDueDate(todo.dueDate) == today }
                .sortedWith(
                    compareBy<TodoEntity> { it.sortIndex == null }
                        .thenBy { it.sortIndex }
                        .thenByDescending { it.createdAt },
                )
            PodUiState(overdue = overdue, dueToday = dueToday)
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), PodUiState())

    private val _isRefreshing = MutableStateFlow(false)
    val isRefreshing: StateFlow<Boolean> = _isRefreshing.asStateFlow()

    init {
        refresh()
        // Same reasoning as TodoListViewModel's own copy of this: sync
        // promptly on regaining network, on top of SyncWorker's own
        // schedule.
        viewModelScope.launch {
            connectivityObserver.observe()
                .distinctUntilChanged()
                .filter { online -> online }
                .collect { repository.syncNow() }
        }
    }

    fun refresh() {
        viewModelScope.launch {
            _isRefreshing.value = true
            repository.syncNow()
            _isRefreshing.value = false
        }
    }

    fun completeTodo(id: String) {
        viewModelScope.launch { repository.completeTodo(id) }
    }

    fun deleteTodo(id: String) {
        viewModelScope.launch { repository.deleteTodo(id) }
    }

    /** PodScreen's up/down arrows on each Overdue-section tile — see [move]'s doc comment. */
    fun moveOverdueUp(id: String) = move(uiState.value.overdue, id, delta = -1)
    fun moveOverdueDown(id: String) = move(uiState.value.overdue, id, delta = +1)

    /** PodScreen's up/down arrows on each Due-today-section tile — see [move]'s doc comment. */
    fun moveDueTodayUp(id: String) = move(uiState.value.dueToday, id, delta = -1)
    fun moveDueTodayDown(id: String) = move(uiState.value.dueToday, id, delta = +1)

    /**
     * Swaps [id] with its neighbor [delta] positions away within
     * [section] (the currently-displayed Overdue or Due-today list, taken
     * from the latest emitted [uiState] rather than re-queried, so this
     * always acts on exactly what the user is looking at right now), then
     * hands the *entire* reordered section to
     * [TodoRepository.reorderToday] — see that function's doc comment for
     * why it takes the whole section rather than just the two moved ids.
     * A no-op if [id] is already at the edge in that direction (there's
     * nothing to swap with) — PodScreen also disables the arrow in that
     * case so this is a defensive second check, not the only one.
     */
    private fun move(section: List<TodoEntity>, id: String, delta: Int) {
        val index = section.indexOfFirst { it.id == id }
        if (index == -1) return
        val targetIndex = index + delta
        if (targetIndex < 0 || targetIndex >= section.size) return
        val reordered = section.toMutableList()
        val moved = reordered.removeAt(index)
        reordered.add(targetIndex, moved)
        viewModelScope.launch { repository.reorderToday(reordered.map { it.id }) }
    }

    /**
     * UNUSED since the voice-first pass (see android-app/README.md's
     * "Voice-first" section and TodoListViewModel.addTodoFromVoice's
     * doc comment — same reasoning applies here). Left in place rather
     * than deleted.
     *
     * Same one-shot voice create as TodoListViewModel.addTodoFromVoice, but
     * defaults dueDate to today — matching this screen's own manual-add FAB
     * (see PodScreen's floatingActionButton doc comment) so a voice-added
     * todo actually shows up on Today instead of landing undated on the
     * Todos tab.
     */
    fun addTodoFromVoice(title: String) {
        val trimmed = title.trim()
        if (trimmed.isBlank()) return
        viewModelScope.launch {
            repository.createTodo(
                title = trimmed,
                notes = null,
                priority = Priority.MEDIUM,
                dueDate = DateUtils.formatDueDate(LocalDate.now()),
                reminderAt = null,
                recurrenceRule = null,
                project = null,
                tags = emptyList(),
            )
        }
    }

    /**
     * One-shot read, awaited directly by PodScreen's cold-start
     * `LaunchedEffect` rather than collected as a StateFlow — see
     * VoiceLaunchPreferenceStore.currentlyEnabled's doc comment on why
     * that avoids a race against DataStore's first real emission.
     */
    suspend fun shouldAutoListenOnLaunch(): Boolean = voiceLaunchPreferenceStore.currentlyEnabled()
}

data class PodUiState(
    val overdue: List<TodoEntity> = emptyList(),
    val dueToday: List<TodoEntity> = emptyList(),
) {
    val isEmpty: Boolean get() = overdue.isEmpty() && dueToday.isEmpty()
}
