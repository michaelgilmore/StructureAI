package cc.gilmore.todoai.repository

import android.util.Log
import cc.gilmore.todoai.data.remote.NetworkModule
import cc.gilmore.todoai.data.remote.StatsApiService
import cc.gilmore.todoai.data.remote.dto.ApiErrorBody
import cc.gilmore.todoai.data.remote.dto.StatsResponseDto
import retrofit2.Response

/**
 * `GET /stats` — backs the Insights screen (reachable from Settings; see
 * docs/architecture.md §12.5). No Room cache, same reasoning as
 * JournalRepository/AiRepository above: this is read-only, always-live
 * data computed fresh server-side on every call (see
 * lambdas/stats/index.ts's doc comment on why it's not precomputed), so
 * there's nothing meaningful to cache offline — a stale cached Insights
 * page would just be confusing. Failures surface as a [Result] so
 * InsightsViewModel can show a retry affordance rather than stale zeros.
 */
class StatsRepository(private val api: StatsApiService) {

    suspend fun getStats(): Result<StatsResponseDto> = runCatching {
        unwrap(api.getStats(), "getStats")
    }.onFailure { e -> Log.w(TAG, "getStats: failed", e) }

    private fun <T> unwrap(response: Response<T>, caller: String): T {
        if (response.isSuccessful) {
            return response.body() ?: error("$caller: empty response body")
        }
        val serverMessage = response.errorBody()?.string()?.let { text ->
            runCatching { NetworkModule.json.decodeFromString(ApiErrorBody.serializer(), text).error }.getOrNull()
        }
        Log.w(TAG, "$caller: non-2xx response ${response.code()}${serverMessage?.let { ": $it" } ?: ""}")
        throw StatsRequestException(serverMessage ?: "Request failed (${response.code()})")
    }

    private companion object {
        const val TAG = "TodoAi.StatsRepository"
    }
}

class StatsRequestException(message: String) : Exception(message)
