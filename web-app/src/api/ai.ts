import { apiGet, apiPost } from './client';
import type {
  AiRequestResponseDto,
  ChatRequestBody,
  ChatSendResultDto,
  ChatSubjectType,
  PlanRequestBody,
  PlanResultDto,
  PlanScope,
} from '../model/types';

/**
 * Matches aws-backend/lambdas/ai-orchestrator's routes — mirrors
 * AiRepository.kt. No local cache for AI output here either (same
 * reasoning as that class's doc comment: a plan or chat reply is a live
 * Bedrock call, not offline-first data) — failures just throw ApiError
 * for the caller to show.
 */
export const aiApi = {
  async generatePlan(scope: PlanScope, periodStart: string | null, focus: string | null): Promise<PlanResultDto> {
    const body: PlanRequestBody = { kind: 'plan', mode: 'cloud', scope, periodStart, focus: focus || null };
    const dto = await apiPost<AiRequestResponseDto>('ai/request', body);
    if (!dto.result) throw new Error(`generatePlan: status=${dto.status} but no result`);
    return dto.result as PlanResultDto;
  },

  async sendChatMessage(
    subjectType: ChatSubjectType,
    subjectId: string | null,
    conversationId: string | null,
    message: string,
  ): Promise<ChatSendResultDto> {
    const body: ChatRequestBody = { kind: 'chat', mode: 'cloud', subjectType, subjectId, conversationId, message };
    const dto = await apiPost<AiRequestResponseDto>('ai/request', body);
    if (!dto.result) throw new Error(`sendChatMessage: status=${dto.status} but no result`);
    return dto.result as ChatSendResultDto;
  },

  pollRequest: (reqId: string) => apiGet<AiRequestResponseDto>(`ai/request/${reqId}`),
};
