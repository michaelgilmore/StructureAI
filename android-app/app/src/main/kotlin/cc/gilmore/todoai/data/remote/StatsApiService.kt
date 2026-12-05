package cc.gilmore.todoai.data.remote

import cc.gilmore.todoai.data.remote.dto.StatsResponseDto
import retrofit2.Response
import retrofit2.http.GET

/** Matches aws-backend/lambdas/stats's one route — backs the Insights screen. */
interface StatsApiService {
    @GET("stats")
    suspend fun getStats(): Response<StatsResponseDto>
}
