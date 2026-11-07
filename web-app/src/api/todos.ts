import { apiDelete, apiGet, apiPatch, apiPost } from './client';
import type { CreateTodoRequest, Todo, TodoListResponse, UpdateTodoRequest, UpdateTodoResponse } from '../model/types';

/** Matches aws-backend/infra/lib/api-stack.ts's /todos routes — mirrors TodoApiService.kt. */
export const todosApi = {
  list: (status?: string) => apiGet<TodoListResponse>('todos', { status }),
  get: (id: string) => apiGet<Todo>(`todos/${id}`),
  create: (body: CreateTodoRequest) => apiPost<Todo>('todos', body),
  update: (id: string, body: UpdateTodoRequest) => apiPatch<UpdateTodoResponse>(`todos/${id}`, body),
  remove: (id: string) => apiDelete(`todos/${id}`),
};
