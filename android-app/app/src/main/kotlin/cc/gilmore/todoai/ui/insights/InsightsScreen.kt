package cc.gilmore.todoai.ui.insights

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import cc.gilmore.todoai.data.remote.dto.GoalStatDto
import cc.gilmore.todoai.data.remote.dto.JournalingStatDto
import cc.gilmore.todoai.data.remote.dto.RoutineStatDto
import cc.gilmore.todoai.data.remote.dto.StatsResponseDto
import cc.gilmore.todoai.repository.StatsRepository

/**
 * Read-only — routine adherence, goal timelines, journaling consistency.
 * See docs/architecture.md §12.4/§12.5 for what each section reports and
 * why this reads live rather than from a local cache (StatsRepository's
 * doc comment). Numbers only, not charts — see android-app/README.md's
 * "About verification" if a future pass wants to add the `dataviz` skill's
 * guidance here; this pass kept the Insights screen to what's easy to get
 * right without being able to render and look at it.
 */
@Composable
fun InsightsScreen(
    statsRepository: StatsRepository,
    onBack: () -> Unit,
) {
    val viewModel: InsightsViewModel = viewModel { InsightsViewModel(statsRepository) }
    val uiState by viewModel.uiState.collectAsState()

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Insights") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    IconButton(onClick = viewModel::refresh) {
                        if (uiState.isLoading) {
                            CircularProgressIndicator(modifier = Modifier.padding(4.dp))
                        } else {
                            Icon(Icons.Filled.Refresh, contentDescription = "Refresh")
                        }
                    }
                },
            )
        },
    ) { padding ->
        val stats = uiState.stats
        when {
            uiState.isLoading && stats == null -> {
                Box(modifier = Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            }
            uiState.error != null && stats == null -> {
                Box(modifier = Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.Center) {
                    Text(uiState.error ?: "Couldn't load insights", modifier = Modifier.padding(24.dp))
                }
            }
            stats != null -> {
                Column(
                    modifier = Modifier.fillMaxSize().padding(padding).verticalScroll(rememberScrollState()).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    JournalingSection(stats.journaling)
                    RoutinesSection(stats.routines)
                    GoalsSection(stats.goals)
                }
            }
        }
    }
}

@Composable
private fun SectionTitle(title: String) {
    Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Medium)
}

@Composable
private fun JournalingSection(journaling: JournalingStatDto) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SectionTitle("Journaling consistency")
        Card {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                StatLine("Current streak", "${journaling.currentStreak} day${if (journaling.currentStreak == 1) "" else "s"}")
                StatLine("Longest streak", "${journaling.longestStreak} day${if (journaling.longestStreak == 1) "" else "s"}")
                StatLine("Last 7 days", "${journaling.last7Days}/7")
                StatLine("Last 30 days", "${journaling.last30Days}/30")
                StatLine("Total entries", "${journaling.totalEntries}")
                if (journaling.weeklyWordCounts.any { it.avgWords > 0 }) {
                    Text(
                        "Avg. words/entry by week",
                        style = MaterialTheme.typography.labelMedium,
                        modifier = Modifier.padding(top = 8.dp),
                    )
                    journaling.weeklyWordCounts.forEach { week ->
                        StatLine(week.weekStart, if (week.avgWords > 0) "${week.avgWords}" else "—")
                    }
                }
            }
        }
    }
}

@Composable
private fun RoutinesSection(routines: List<RoutineStatDto>) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SectionTitle("Routine adherence")
        if (routines.isEmpty()) {
            EmptyCard("No active routines yet.")
        } else {
            routines.forEach { routine ->
                Card {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(routine.title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
                        StatLine(
                            "This ${routine.period}",
                            "${routine.currentPeriod.doneCount}/${routine.targetCount}",
                        )
                        Text(
                            "Last ${routine.history.size} periods",
                            style = MaterialTheme.typography.labelMedium,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            routine.history.forEach { period ->
                                Text("${period.doneCount}", style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun GoalsSection(goals: List<GoalStatDto>) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SectionTitle("Goal progress")
        if (goals.isEmpty()) {
            EmptyCard("No active goals yet.")
        } else {
            goals.forEach { goal ->
                Card {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(goal.title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
                        if (goal.notes.isEmpty()) {
                            Text(
                                "No progress notes yet — these come from the evening Day Review.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        } else {
                            // Newest first for display — a log reads most naturally most-recent-first, though the API returns oldest-first (see GoalStatDto's doc comment).
                            goal.notes.sortedByDescending { it.date }.forEach { note ->
                                Column(modifier = Modifier.padding(top = 4.dp)) {
                                    Text(note.date, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Text(note.note, style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun StatLine(label: String, value: String) {
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
    }
}

@Composable
private fun EmptyCard(text: String) {
    Card(colors = CardDefaults.cardColors()) {
        Text(text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(16.dp))
    }
}
