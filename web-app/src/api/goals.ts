import { apiDelete, apiGet, apiPatch, apiPost } from './client';
import type { CreateGoalRequest, Goal, GoalListResponse, UpdateGoalRequest } from '../model/types';

/** Matches aws-backend/infra/lib/api-stack.ts's /goals routes — mirrors GoalApiService.kt. */
export const goalsApi = {
  list: () => apiGet<GoalListResponse>('goals'),
  get: (id: string) => apiGet<Goal>(`goals/${id}`),
  create: (body: CreateGoalRequest) => apiPost<Goal>('goals', body),
  update: (id: string, body: UpdateGoalRequest) => apiPatch<Goal>(`goals/${id}`, body),
  remove: (id: string) => apiDelete(`goals/${id}`),
};
