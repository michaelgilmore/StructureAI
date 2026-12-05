package cc.gilmore.todoai.ui.dialog

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Checklist
import androidx.compose.material.icons.filled.Send
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import cc.gilmore.todoai.model.ChatSubjectType
import cc.gilmore.todoai.repository.AiRepository
import cc.gilmore.todoai.repository.GoalRepository
import cc.gilmore.todoai.repository.JournalRepository
import cc.gilmore.todoai.repository.TodoRepository

@Composable
fun DialogScreen(
    aiRepository: AiRepository,
    todoRepository: TodoRepository,
    goalRepository: GoalRepository,
    journalRepository: JournalRepository,
    subjectType: ChatSubjectType,
    subjectId: String?,
    subjectLabel: String,
    onBack: () -> Unit,
    onOpenTodo: (String) -> Unit,
) {
    // Keyed on the subject so navigating from one grounded chat straight
    // to another (e.g. todo A's "Ask AI" -> back -> todo B's "Ask AI")
    // gets a fresh ViewModel/conversation instead of reusing todo A's.
    val viewModel: DialogViewModel = viewModel(key = "$subjectType:$subjectId") {
        DialogViewModel(aiRepository, todoRepository, goalRepository, journalRepository, subjectType, subjectId, subjectLabel)
    }
    val uiState by viewModel.uiState.collectAsState()
    val listState = rememberLazyListState()

    LaunchedEffect(uiState.messages.size) {
        if (uiState.messages.isNotEmpty()) listState.animateScrollToItem(uiState.messages.size - 1)
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(uiState.subjectLabel) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
            )
        },
        bottomBar = {
            Row(
                modifier = Modifier.fillMaxWidth().padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = uiState.draft,
                    onValueChange = viewModel::onDraftChange,
                    modifier = Modifier.weight(1f),
                    placeholder = { Text("Ask something…") },
                    enabled = !uiState.isSending,
                )
                IconButton(onClick = viewModel::send, enabled = !uiState.isSending && uiState.draft.isNotBlank()) {
                    if (uiState.isSending) {
                        CircularProgressIndicator(modifier = Modifier.padding(4.dp))
                    } else {
                        Icon(Icons.Filled.Send, contentDescription = "Send")
                    }
                }
            }
        },
    ) { padding ->
        if (uiState.messages.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.Center) {
                Text(
                    "Ask anything — grounded in ${uiState.subjectLabel.lowercase()}",
                    style = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.padding(24.dp),
                )
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize().padding(padding),
                contentPadding = PaddingValues(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(uiState.messages) { message ->
                    ChatBubble(
                        message = message,
                        onOpenTodo = onOpenTodo,
                        onAcceptDueDateSuggestion = { suggestion -> viewModel.acceptDueDateSuggestion(message.id, suggestion) },
                        onNarrativeChange = { text -> viewModel.updateJournalNarrative(message.id, text) },
                        onToggleTodo = { todoId -> viewModel.toggleJournalDraftTodo(message.id, todoId) },
                        onToggleGoalNote = { goalId -> viewModel.toggleJournalDraftGoalNote(message.id, goalId) },
                        onSaveJournalEntry = { viewModel.saveJournalEntry(message.id) },
                    )
                }
            }
        }
    }
}

@Composable
private fun ChatBubble(
    message: ChatMessageUi,
    onOpenTodo: (String) -> Unit,
    onAcceptDueDateSuggestion: (DueDateSuggestionUi) -> Unit,
    onNarrativeChange: (String) -> Unit,
    onToggleTodo: (String) -> Unit,
    onToggleGoalNote: (String) -> Unit,
    onSaveJournalEntry: () -> Unit,
) {
    val isUser = message.role == "user"
    Column(modifier = Modifier.fillMaxWidth()) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start) {
            Card(
                colors = when {
                    message.isError -> CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)
                    isUser -> CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)
                    else -> CardDefaults.cardColors()
                },
            ) {
                Text(message.text, modifier = Modifier.padding(12.dp))
            }
        }
        // One tappable chip per todo this reply actually created (see
        // AiDto.kt's ChatSendResultDto.createdTodos doc comment) — already
        // upserted into Room by DialogViewModel.send by the time this
        // renders, so tapping straight into TodoDetailScreen shows real
        // synced data, not a preview.
        if (message.createdTodos.isNotEmpty()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                message.createdTodos.forEach { todo ->
                    AssistChip(
                        onClick = { onOpenTodo(todo.id) },
                        label = { Text(todo.title) },
                        leadingIcon = { Icon(Icons.Filled.Checklist, contentDescription = null, modifier = Modifier.size(AssistChipDefaults.IconSize)) },
                        modifier = Modifier.wrapContentWidth(),
                    )
                }
            }
        }
        // One card per suggested due-date change (see AiDto.kt's
        // DueDateChangeSuggestionDto and DialogViewModel's
        // DueDateSuggestionUi doc comments) — only ever present in a
        // "planning" conversation. Unlike createdTodos above, nothing here
        // has happened yet: the person has to tap Accept before
        // acceptDueDateSuggestion actually changes the todo.
        if (message.dueDateSuggestions.isNotEmpty()) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                message.dueDateSuggestions.forEach { suggestion ->
                    DueDateSuggestionCard(suggestion, onOpenTodo, onAcceptDueDateSuggestion)
                }
            }
        }
        // The Day Review's drafted narrative (see JournalDraftUi's doc
        // comment) — only ever present for subjectType == DAY_REVIEW, and
        // only once the AI has decided there's enough to summarize, same
        // as the due-date suggestions above.
        message.journalDraft?.let { draft ->
            JournalDraftCard(
                draft = draft,
                onNarrativeChange = onNarrativeChange,
                onToggleTodo = onToggleTodo,
                onToggleGoalNote = onToggleGoalNote,
                onSave = onSaveJournalEntry,
            )
        }
    }
}

@Composable
private fun JournalDraftCard(
    draft: JournalDraftUi,
    onNarrativeChange: (String) -> Unit,
    onToggleTodo: (String) -> Unit,
    onToggleGoalNote: (String) -> Unit,
    onSave: () -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer),
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text("Today's journal entry", style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Medium)
            OutlinedTextField(
                value = draft.narrative,
                onValueChange = onNarrativeChange,
                modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                enabled = !draft.isSaving && !draft.isSaved,
                minLines = 3,
            )
            if (draft.todos.isNotEmpty()) {
                Text("Mark done", style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(top = 12.dp))
                draft.todos.forEach { todo ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(
                            checked = todo.included,
                            onCheckedChange = { onToggleTodo(todo.id) },
                            enabled = !draft.isSaving && !draft.isSaved,
                        )
                        Text(todo.title, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
            if (draft.goalNotes.isNotEmpty()) {
                Text("Goal progress", style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(top = 12.dp))
                draft.goalNotes.forEach { note ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(
                            checked = note.included,
                            onCheckedChange = { onToggleGoalNote(note.goalId) },
                            enabled = !draft.isSaving && !draft.isSaved,
                        )
                        Column {
                            Text(note.title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                            Text(note.note, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
            if (draft.saveError != null) {
                Text(
                    draft.saveError,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier.padding(top = 8.dp),
                )
            }
            Row(modifier = Modifier.padding(top = 12.dp)) {
                if (draft.isSaved) {
                    AssistChip(
                        onClick = {},
                        enabled = false,
                        label = { Text("Saved") },
                        leadingIcon = { Icon(Icons.Filled.Check, contentDescription = null, modifier = Modifier.size(AssistChipDefaults.IconSize)) },
                    )
                } else {
                    FilledTonalButton(onClick = onSave, enabled = !draft.isSaving) {
                        if (draft.isSaving) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp))
                        } else {
                            Text("Save journal entry")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DueDateSuggestionCard(
    suggestion: DueDateSuggestionUi,
    onOpenTodo: (String) -> Unit,
    onAccept: (DueDateSuggestionUi) -> Unit,
) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer)) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(suggestion.title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
            Text(
                text = if (suggestion.currentDueDate != null) {
                    "Move to ${suggestion.newDueDate} (was ${suggestion.currentDueDate})"
                } else {
                    "Set due date to ${suggestion.newDueDate}"
                },
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(top = 2.dp),
            )
            Text(suggestion.rationale, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 4.dp))
            Row(modifier = Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (suggestion.isApplied) {
                    AssistChip(
                        onClick = {},
                        enabled = false,
                        label = { Text("Moved") },
                        leadingIcon = { Icon(Icons.Filled.Check, contentDescription = null, modifier = Modifier.size(AssistChipDefaults.IconSize)) },
                    )
                } else {
                    FilledTonalButton(onClick = { onAccept(suggestion) }) {
                        Text("Accept")
                    }
                }
                TextButton(onClick = { onOpenTodo(suggestion.todoId) }) {
                    Text("View todo")
                }
            }
        }
    }
}
