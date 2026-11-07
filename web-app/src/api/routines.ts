import { apiDelete, apiGet, apiPatch, apiPost } from './client';
import type { CreateRoutineRequest, Routine, RoutineListResponse, UpdateRoutineRequest } from '../model/types';

/** Matches aws-backend/infra/lib/api-stack.ts's /routines routes — mirrors RoutineApiService.kt (android-app). */
export const routinesApi = {
  list: () => apiGet<RoutineListResponse>('routines'),
  get: (id: string) => apiGet<Routine>(`routines/${id}`),
  create: (body: CreateRoutineRequest) => apiPost<Routine>('routines', body),
  update: (id: string, body: UpdateRoutineRequest) => apiPatch<Routine>(`routines/${id}`, body),
  remove: (id: string) => apiDelete(`routines/${id}`),
};
