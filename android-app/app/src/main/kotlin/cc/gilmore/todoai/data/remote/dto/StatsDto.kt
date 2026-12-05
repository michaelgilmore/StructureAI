package cc.gilmore.todoai.data.remote.dto

import kotlinx.serialization.Serializable

/**
 * Wire shapes for aws-backend/lambdas/stats — `GET /stats`. See
 * ../../../../../../../../docs/architecture.md §12.4 for the aggregation
 * this mirrors. Read-only, no request body, and nothing here is cached
 * offline — see StatsRepository's doc comment for why.
 */

@Serializable
data class RoutinePeriodStatDto(
    val periodStart: String,
    val doneCount: Int,
)

@Serializable
data class RoutineStatDto(
    val routineId: String,
    val title: String,
    val targetCount: Int,
    val period: String, // "day" | "week" | "month"
    val currentPeriod: RoutinePeriodStatDto,
    /** Oldest to newest, 8 periods including the current one. */
    val history: List<RoutinePeriodStatDto> = emptyList(),
)

@Serializable
data class GoalProgressNoteStatDto(
    val date: String,
    val note: String,
)

@Serializable
data class GoalStatDto(
    val goalId: String,
    val title: String,
    /** Oldest to newest — see shared/types.ts's GoalProgressNote doc comment (a logged timeline, not a counter; Decision 0006). */
    val notes: List<GoalProgressNoteStatDto> = emptyList(),
)

@Serializable
data class WeeklyWordCountDto(
    val weekStart: String,
    val avgWords: Int,
)

@Serializable
data class JournalingStatDto(
    val totalEntries: Int,
    val last7Days: Int,
    val last30Days: Int,
    /** Consecutive days with an entry, counting back from today (or yesterday if today's review isn't done yet). */
    val currentStreak: Int,
    val longestStreak: Int,
    /** Oldest to newest, 8 weeks. */
    val weeklyWordCounts: List<WeeklyWordCountDto> = emptyList(),
)

@Serializable
data class StatsResponseDto(
    val routines: List<RoutineStatDto> = emptyList(),
    val goals: List<GoalStatDto> = emptyList(),
    val journaling: JournalingStatDto,
)
