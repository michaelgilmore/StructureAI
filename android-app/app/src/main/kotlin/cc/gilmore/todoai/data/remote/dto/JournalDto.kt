package cc.gilmore.todoai.data.remote.dto

import kotlinx.serialization.Serializable

/**
 * Wire shapes for aws-backend/lambdas/journal-api — `POST /journal`. See
 * ../../../../../../../../docs/architecture.md §12.2,
 * ../../../../../../../../docs/decisions/0005-day-review-reuses-chat-not-a-new-ai-kind.md,
 * and aws-backend/shared/journal-schema.ts / shared/types.ts on the
 * backend. Field names match the JSON exactly, same convention as
 * TodoDto.kt.
 *
 * This is what DialogViewModel sends once the person has reviewed and
 * confirmed a Day Review's draft (see AiDto.kt's JournalDraftDto, which is
 * the model's PROPOSAL — this request is what actually happens): it is
 * never built straight from that draft without the person seeing it
 * first.
 */

@Serializable
data class ConfirmedGoalNoteRequest(
    val goalId: String,
    val note: String,
)

/** Request body for POST /journal — matches createJournalEntrySchema on the backend. */
@Serializable
data class SaveJournalEntryRequest(
    /** The day this entry is ABOUT, not when it's being saved. YYYY-MM-DD. */
    val date: String,
    val narrative: String,
    /** Which Day Review conversation this was drafted from, if any. */
    val conversationId: String? = null,
    /** Only the todo ids the person left checked in the app. */
    val confirmedTodoIds: List<String>? = null,
    val confirmedGoalNotes: List<ConfirmedGoalNoteRequest>? = null,
)

@Serializable
data class JournalEntryStatsDto(
    val todosPlanned: Int,
    val todosCompleted: Int,
    val todosCarriedOver: Int,
)

/**
 * Mirrors shared/types.ts's JournalEntryItem (server's stripKeys()'d
 * copy — `userId`/`PK`/`SK`/`entityType` dropped silently by
 * NetworkModule.json's `ignoreUnknownKeys`, same as every other *Dto in
 * this package).
 */
@Serializable
data class JournalEntryDto(
    val id: String,
    val date: String,
    val narrative: String,
    val conversationId: String? = null,
    val planRef: String? = null,
    val engine: String? = null,
    val stats: JournalEntryStatsDto,
    val createdAt: String,
    val updatedAt: String,
)

/**
 * Response body for POST /journal. [completedTodos] are full [TodoDto]s
 * for whichever [SaveJournalEntryRequest.confirmedTodoIds] the server
 * actually transitioned to done (it silently skips an id that's missing
 * or already done — see lambdas/journal-api/index.ts's doc comment) — the
 * same "server actually did something, fold its result straight into
 * Room" pattern as ChatSendResultDto.createdTodos, via
 * [cc.gilmore.todoai.repository.TodoRepository.upsertFromServer].
 */
@Serializable
data class SaveJournalEntryResponse(
    val journalEntry: JournalEntryDto,
    val completedTodos: List<TodoDto> = emptyList(),
)
