package cc.gilmore.todoai.data.remote

import cc.gilmore.todoai.data.remote.dto.SaveJournalEntryRequest
import cc.gilmore.todoai.data.remote.dto.SaveJournalEntryResponse
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.POST

/**
 * Matches aws-backend/lambdas/journal-api's one route — see
 * JournalRepository's doc comment for why there's no GET/PATCH/DELETE
 * here yet.
 */
interface JournalApiService {
    @POST("journal")
    suspend fun saveJournalEntry(@Body body: SaveJournalEntryRequest): Response<SaveJournalEntryResponse>
}
