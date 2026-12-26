package cc.gilmore.todoai.ui.pod

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.NightsStay
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import android.util.Log
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import cc.gilmore.todoai.connectivity.ConnectivityObserver
import cc.gilmore.todoai.data.local.VoiceLaunchPreferenceStore
import cc.gilmore.todoai.repository.AiRepository
import cc.gilmore.todoai.repository.TodoRepository
import cc.gilmore.todoai.ui.components.TodoRow
import cc.gilmore.todoai.ui.components.VoiceInputButton
import kotlinx.coroutines.launch

/**
 * "Today" tab — the Plan Of the Day: every open todo due today or overdue,
 * grouped into two sections. See PodViewModel's doc comment for exactly
 * what counts and how it's derived. Reuses `ui/components/TodoRow.kt` for
 * each row (same checkbox/delete/tap behavior as the main todo list) and
 * PlannerScreen/ReportScreen's general screen shape (TopAppBar + content),
 * not the AI-generated agenda `PlannerScreen` builds — this is a plain
 * mechanical due-date filter, no model call involved.
 *
 * Used to also own the cold-start "auto-listen" check (SettingsScreen's
 * "Listen for what to do when I open the app" switch, which would fire
 * right here since this is the start destination — see NavGraph's
 * `startDestination = Routes.POD`), currently disabled — see the
 * LaunchedEffect below and NavGraph.kt's matching change for why
 * (a launch-time crash was showing up right around when the related
 * "Use voice this launch?" prompt appeared).
 *
 * The mic FAB still drives the same voice-first session
 * (`ui/components/VoiceInputButton.kt`'s `rememberVoiceCommandLauncher`)
 * — "What would you like to do?", not just "add a todo" — see
 * android-app/README.md's "Voice-first" section.
 */
@Composable
fun PodScreen(
    repository: TodoRepository,
    aiRepository: AiRepository,
    connectivityObserver: ConnectivityObserver,
    voiceLaunchPreferenceStore: VoiceLaunchPreferenceStore,
    onOpenTodo: (String) -> Unit,
    onAddTodo: () -> Unit,
    onOpenSettings: () -> Unit,
    onStartPlanning: () -> Unit,
    onReviewToday: () -> Unit,
) {
    val viewModel: PodViewModel = viewModel { PodViewModel(repository, connectivityObserver, voiceLaunchPreferenceStore) }
    val uiState by viewModel.uiState.collectAsState()
    val isRefreshing by viewModel.isRefreshing.collectAsState()
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    // Cold-start auto-listen is temporarily disabled — see NavGraph.kt's
    // matching change (which also stopped showing the "Use voice this
    // launch?" prompt this depended on) for why: a launch-time crash was
    // showing up right around when that prompt appeared, and rather than
    // ship a guess as the fix, the whole automatic startup path is off for
    // now. The Settings "Listen for a new todo when I open the app" switch
    // still exists and is still readable via `viewModel.shouldAutoListenOnLaunch()`
    // — it's just not acted on here anymore — and the mic FAB below is
    // completely unaffected (manual, not "at startup"; it builds its own
    // separate `rememberVoiceCommandLauncher` inside `VoiceInputButton`).
    // This used to also build a top-level `startVoiceSession` from
    // `rememberVoiceCommandLauncher(todoRepository = repository, aiRepository
    // = aiRepository, onStartPlanning = onStartPlanning, onSpoken = { text ->
    // scope.launch { snackbarHostState.showSnackbar(text) } }, onUnavailable
    // = { scope.launch { snackbarHostState.showSnackbar("Voice input isn't
    // available on this device") } })` purely to call from the effect below
    // — removed along with the effect's body since an unused one just adds
    // a second, dead `ActivityResultLauncher` registration. Restore both
    // together (checking `application.hasAutoListenedThisLaunch` /
    // `application.voiceLaunchPromptDecision ?: viewModel.shouldAutoListenOnLaunch()`
    // and calling `startVoiceSession()`) once a real logcat confirms the
    // actual cause and a real fix lands.
    LaunchedEffect(Unit) {
        Log.d(TAG, "auto-listen: disabled for now, skipping")
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Today") },
                actions = {
                    IconButton(onClick = viewModel::refresh) {
                        if (isRefreshing) {
                            CircularProgressIndicator(modifier = Modifier.padding(4.dp))
                        } else {
                            Icon(Icons.Filled.Refresh, contentDescription = "Refresh")
                        }
                    }
                    // Opens the evening Day Review — same Dialog shell as
                    // Planner's "Ask AI", grounded in today's date instead
                    // of a todo/plan (subjectType = DAY_REVIEW, subjectId =
                    // today, wire-formatted — see docs/architecture.md
                    // §12.2 and ChatSubjectType.DAY_REVIEW's doc comment).
                    // Reachable from here rather than a new bottom-nav tab,
                    // same reasoning as Insights living under Settings.
                    IconButton(onClick = onReviewToday) {
                        Icon(Icons.Filled.NightsStay, contentDescription = "Review today")
                    }
                    IconButton(onClick = onOpenSettings) {
                        Icon(Icons.Filled.Settings, contentDescription = "Settings")
                    }
                },
            )
        },
        snackbarHost = { SnackbarHost(snackbarHostState) },
        floatingActionButton = {
            Column(horizontalAlignment = Alignment.End) {
                VoiceInputButton(
                    todoRepository = repository,
                    aiRepository = aiRepository,
                    onStartPlanning = onStartPlanning,
                    onSpoken = { text -> scope.launch { snackbarHostState.showSnackbar(text) } },
                    onUnavailable = {
                        scope.launch { snackbarHostState.showSnackbar("Voice input isn't available on this device") }
                    },
                )
                Spacer(modifier = Modifier.height(12.dp))
                FloatingActionButton(onClick = onAddTodo) {
                    Icon(Icons.Filled.Add, contentDescription = "Add todo")
                }
            }
        },
    ) { padding ->
        if (uiState.isEmpty) {
            Column(
                modifier = Modifier.fillMaxSize().padding(padding),
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text("Nothing due today or overdue — you're all caught up.", style = MaterialTheme.typography.bodyLarge)
            }
        } else {
            LazyColumn(modifier = Modifier.fillMaxSize().padding(padding)) {
                if (uiState.overdue.isNotEmpty()) {
                    item(key = "overdue-header") {
                        SectionHeader("Overdue (${uiState.overdue.size})", isError = true)
                    }
                    itemsIndexed(uiState.overdue, key = { _, todo -> todo.id }) { index, todo ->
                        TodoRow(
                            todo = todo,
                            onToggleComplete = { viewModel.completeTodo(todo.id) },
                            onDelete = { viewModel.deleteTodo(todo.id) },
                            onClick = { onOpenTodo(todo.id) },
                            showPriority = true,
                            onMoveUp = if (index > 0) ({ viewModel.moveOverdueUp(todo.id) }) else null,
                            onMoveDown = if (index < uiState.overdue.lastIndex) ({ viewModel.moveOverdueDown(todo.id) }) else null,
                        )
                    }
                }
                if (uiState.dueToday.isNotEmpty()) {
                    item(key = "today-header") {
                        SectionHeader("Due today (${uiState.dueToday.size})")
                    }
                    itemsIndexed(uiState.dueToday, key = { _, todo -> todo.id }) { index, todo ->
                        TodoRow(
                            todo = todo,
                            onToggleComplete = { viewModel.completeTodo(todo.id) },
                            onDelete = { viewModel.deleteTodo(todo.id) },
                            onClick = { onOpenTodo(todo.id) },
                            showPriority = true,
                            onMoveUp = if (index > 0) ({ viewModel.moveDueTodayUp(todo.id) }) else null,
                            onMoveDown = if (index < uiState.dueToday.lastIndex) ({ viewModel.moveDueTodayDown(todo.id) }) else null,
                        )
                    }
                }
            }
        }
    }
}

private const val TAG = "TodoAi.PodScreen"

@Composable
private fun SectionHeader(title: String, isError: Boolean = false) {
    Text(
        title.uppercase(),
        style = MaterialTheme.typography.labelMedium,
        color = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
        modifier = Modifier.padding(start = 16.dp, top = 16.dp, end = 16.dp, bottom = 4.dp),
    )
}
