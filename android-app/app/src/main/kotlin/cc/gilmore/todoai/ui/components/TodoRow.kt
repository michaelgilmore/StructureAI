package cc.gilmore.todoai.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import cc.gilmore.todoai.data.local.SyncState
import cc.gilmore.todoai.data.local.TodoEntity
import cc.gilmore.todoai.model.Priority
import cc.gilmore.todoai.model.TodoStatus
import cc.gilmore.todoai.util.DateUtils

/**
 * One todo as a card row: checkbox, title (strikethrough when done),
 * completed-date or due-date line, an unsynced-changes indicator, and a
 * delete button. Originally private to `ui/todolist/TodoListScreen.kt`;
 * pulled out here so `ui/pod/PodScreen.kt` (the Plan Of the Day screen)
 * can render the exact same row for its overdue/due-today lists instead of
 * a second, drifting copy.
 *
 * [showPriority] defaults to false (TodoListScreen's plain list doesn't
 * show it) — PodScreen passes true, since knowing a tile's priority at a
 * glance is more useful on a dense Overdue/Due-today view than on the full
 * list, where tapping in for detail is already the norm.
 *
 * [onMoveUp]/[onMoveDown] default to null, which also hides the up/down
 * arrow column entirely — TodoListScreen never passes these (its list
 * isn't manually reorderable). PodScreen passes both, one of them null
 * exactly when that tile is at the top/bottom of its section (there's
 * nothing to swap with), which disables just that one arrow without
 * hiding the whole column — see PodViewModel.move's doc comment for how
 * the reorder itself is computed.
 */
@Composable
fun TodoRow(
    todo: TodoEntity,
    onToggleComplete: () -> Unit,
    onDelete: () -> Unit,
    onClick: () -> Unit,
    showPriority: Boolean = false,
    onMoveUp: (() -> Unit)? = null,
    onMoveDown: (() -> Unit)? = null,
) {
    val isDone = todo.status == TodoStatus.DONE
    Card(
        modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp),
        onClick = onClick,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Checkbox(checked = isDone, onCheckedChange = { onToggleComplete() })
            Column(modifier = Modifier.weight(1f).padding(start = 8.dp)) {
                Text(
                    todo.title,
                    style = MaterialTheme.typography.bodyLarge,
                    textDecoration = if (isDone) TextDecoration.LineThrough else null,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (showPriority) {
                        Text(
                            todo.priority.wireValue.replaceFirstChar { it.uppercase() },
                            style = MaterialTheme.typography.bodySmall,
                            // High stands out the same way the Overdue
                            // section header already does (both "needs
                            // attention" signals); Low recedes a bit so the
                            // common Medium case stays visually neutral.
                            color = when (todo.priority) {
                                Priority.HIGH -> MaterialTheme.colorScheme.error
                                Priority.MEDIUM -> MaterialTheme.colorScheme.onSurface
                                Priority.LOW -> MaterialTheme.colorScheme.onSurfaceVariant
                            },
                        )
                    }
                    if (isDone && todo.completedAt != null) {
                        Text(DateUtils.displayCompletedAt(todo.completedAt), style = MaterialTheme.typography.bodySmall)
                    } else if (todo.dueDate != null) {
                        Text(DateUtils.displayDueDate(todo.dueDate), style = MaterialTheme.typography.bodySmall)
                    }
                    if (todo.syncState != SyncState.SYNCED) {
                        Icon(
                            Icons.Filled.Sync,
                            contentDescription = "Not yet synced",
                            modifier = Modifier.padding(top = 2.dp),
                        )
                    }
                }
            }
            if (onMoveUp != null || onMoveDown != null) {
                Column {
                    IconButton(onClick = { onMoveUp?.invoke() }, enabled = onMoveUp != null, modifier = Modifier.size(32.dp)) {
                        Icon(Icons.Filled.KeyboardArrowUp, contentDescription = "Move up")
                    }
                    IconButton(onClick = { onMoveDown?.invoke() }, enabled = onMoveDown != null, modifier = Modifier.size(32.dp)) {
                        Icon(Icons.Filled.KeyboardArrowDown, contentDescription = "Move down")
                    }
                }
            }
            IconButton(onClick = onDelete) {
                Icon(Icons.Filled.Delete, contentDescription = "Delete")
            }
        }
    }
}
