package cc.gilmore.todoai.repository

import android.util.Log
import cc.gilmore.todoai.data.remote.JournalApiService
import cc.gilmore.todoai.data.remote.NetworkModule
import cc.gilmore.todoai.data.remote.dto.ApiErrorBody
import cc.gilmore.todoai.data.remote.dto.ConfirmedGoalNoteRequest
import cc.gilmore.todoai.data.remote.dto.SaveJournalEntryRequest
import cc.gilmore.todoai.data.remote.dto.SaveJournalEntryResponse
import retrofit2.Response

/**
 * `POST /journal` — saves a Day Review's confirmed narrative, along with
 * whichever todo completions and goal-progress notes the person left
 * checked. Deliberately no Room cache here, same reasoning as
 * AiRepository (see that class's doc comment): a journal save is a live,
 * one-shot write the person just confirmed in DialogScreen, not
 * offline-first data the UI reads back from, so a failure is surfaced as
 * a [Result] rather than swallowed — DialogViewModel can show "couldn't
 * save, try again" instead of silently losing the entry.
 *
 * [cc.gilmore.todoai.repository.TodoRepository.upsertFromServer] is what
 * the caller should use to fold [SaveJournalEntryResponse.completedTodos]
 * into Room afterward — the same "server actually did something, fold its
 * result straight into the local cache" pattern already used for AI-
 * created todos (see AiDto.kt's ChatSendResultDto.createdTodos doc
 * comment). This repository itself only talks to the server.
 */
class JournalRepository(private val api: JournalApiService) {

    suspend fun saveEntry(
        date: String,
        narrative: String,
        conversationId: String?,
        confirmedTodoIds: List<String> = emptyList(),
        confirmedGoalNotes: List<ConfirmedGoalNoteRequest> = emptyList(),
    ): Result<SaveJournalEntryResponse> = runCatching {
        val response = api.saveJournalEntry(
            SaveJournalEntryRequest(
                date = date,
                narrative = narrative,
                conversationId = conversationId,
                confirmedTodoIds = confirmedTodoIds.ifEmpty { null },
                confirmedGoalNotes = confirmedGoalNotes.ifEmpty { null },
            ),
        )
        unwrap(response, "saveEntry")
    }.onFailure { e -> Log.w(TAG, "saveEntry: failed", e) }

    /** Same shape as AiRepository.unwrap — see that function's doc comment — just generic over the response body type since this service only has the one call. */
    private fun <T> unwrap(response: Response<T>, caller: String): T {
        if (response.isSuccessful) {
            return response.body() ?: error("$caller: empty response body")
        }
        val serverMessage = response.errorBody()?.string()?.let { text ->
            runCatching { NetworkModule.json.decodeFromString(ApiErrorBody.serializer(), text).error }.getOrNull()
        }
        Log.w(TAG, "$caller: non-2xx response ${response.code()}${serverMessage?.let { ": $it" } ?: ""}")
        throw JournalRequestException(serverMessage ?: "Request failed (${response.code()})")
    }

    private companion object {
        const val TAG = "TodoAi.JournalRepository"
    }
}

class JournalRequestException(message: String) : Exception(message)
