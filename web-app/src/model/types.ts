// Mirrors aws-backend/shared/types.ts and the Kotlin DTOs under
// android-app/app/src/main/kotlin/cc/gilmore/todoai/{model,data/remote/dto}/ —
// field names match the JSON wire format exactly (same convention the
// Android app's *Dto.kt files document).

export type TodoStatus = 'open' | 'done';
export type Priority = 'low' | 'medium' | 'high';
export type GoalStatus = 'active' | 'archived';
export type RoutinePeriod = 'day' | 'week' | 'month';
export type RoutineStatus = 'active' | 'archived';

export interface Todo {
  id: string;
  title: string;
  notes?: string | null;
  status: TodoStatus;
  priority: Priority;
  dueDate?: string | null; // YYYY-MM-DD
  reminderAt?: string | null; // ISO-8601 UTC instant
  recurrenceRule?: string | null;
  project?: string | null;
  tags: string[];
  source: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  routineId?: string | null;
  /**
   * Manual drag-to-reorder position within the Today screen's
   * Overdue/Due-today sections — see TodayPage.tsx's sort comparator and
   * aws-backend/shared/todo-schema.ts's doc comment on this same field.
   * Null/absent until the user first reorders that section on either
   * client. Not used anywhere outside the Today screen.
   */
  sortIndex?: number | null;
}

export interface TodoListResponse {
  items: Todo[];
}

export interface UpdateTodoResponse extends Todo {
  nextOccurrence?: Todo | null;
}

export interface CreateTodoRequest {
  title: string;
  notes?: string | null;
  priority?: Priority;
  dueDate?: string | null;
  reminderAt?: string | null;
  recurrenceRule?: string | null;
  project?: string | null;
  tags?: string[];
  routineId?: string | null;
}

export interface UpdateTodoRequest {
  title?: string;
  notes?: string | null;
  status?: TodoStatus;
  priority?: Priority;
  dueDate?: string | null;
  reminderAt?: string | null;
  recurrenceRule?: string | null;
  project?: string | null;
  tags?: string[];
  routineId?: string | null;
  sortIndex?: number | null;
}

export interface Goal {
  id: string;
  title: string;
  notes?: string | null;
  targetDate?: string | null;
  status: GoalStatus;
  createdAt: string;
  updatedAt: string;
  /** Free-text label shown as a badge on the goal's tile, e.g. "2027 Resolution" — also the Goals screen's filter dimension. Null/absent means untagged. */
  tag?: string | null;
  /** Manually set on the goal's edit dialog, 0-100 — there's no todo/subtask link to derive this from (unlike Routine's doneCount), so it's just whatever the user last set it to. Always present (defaults to 0 on create). */
  progress: number;
}

export interface GoalListResponse {
  items: Goal[];
}

export interface CreateGoalRequest {
  title: string;
  notes?: string | null;
  targetDate?: string | null;
  tag?: string | null;
  progress?: number;
}

export interface UpdateGoalRequest {
  title?: string;
  notes?: string | null;
  targetDate?: string | null;
  tag?: string | null;
  progress?: number;
  status?: GoalStatus;
}

export interface Routine {
  id: string;
  title: string;
  notes?: string | null;
  targetCount: number;
  period: RoutinePeriod;
  /** 24-hour "HH:MM" — only meaningful (and only settable, via RoutineEditDialog) when period='day'. Null/absent means no time set. */
  timeOfDay?: string | null;
  status: RoutineStatus;
  createdAt: string;
  updatedAt: string;
}

export interface RoutineListResponse {
  items: Routine[];
}

export interface CreateRoutineRequest {
  title: string;
  notes?: string | null;
  targetCount: number;
  period: RoutinePeriod;
  timeOfDay?: string | null;
}

export interface UpdateRoutineRequest {
  title?: string;
  notes?: string | null;
  targetCount?: number;
  period?: RoutinePeriod;
  timeOfDay?: string | null;
  status?: RoutineStatus;
}

export interface ApiErrorBody {
  error: string;
  details?: unknown;
}

// --- AI (Phase 2) — mirrors AiDto.kt ---

export type ChatSubjectType = 'plan' | 'todo' | 'general' | 'planning';
export type PlanScope = 'day' | 'week' | 'month' | 'year';
export type AiMode = 'cloud' | 'home';

export interface PlanRequestBody {
  kind: 'plan';
  mode: AiMode;
  scope: PlanScope;
  periodStart?: string | null;
  focus?: string | null;
}

export interface ChatRequestBody {
  kind: 'chat';
  mode: AiMode;
  subjectType: ChatSubjectType;
  subjectId?: string | null;
  conversationId?: string | null;
  message: string;
}

export interface AiRequestResponseDto {
  reqId: string;
  status: 'sent' | 'done' | 'failed';
  kind?: string;
  mode?: string;
  result?: unknown;
  error?: string;
}

export interface PlanItemDto {
  todoId: string;
  rationale: string;
}

export interface DueDateChangeSuggestionDto {
  todoId: string;
  newDueDate: string;
  rationale: string;
}

export interface PlanResultDto {
  scope: PlanScope;
  periodStart: string;
  periodEnd: string;
  summary: string;
  items: PlanItemDto[];
  engine: string;
  generatedAt: string;
}

export interface ChatSendResultDto {
  conversationId: string;
  subjectType: ChatSubjectType;
  subjectId?: string | null;
  reply: string;
  createdTodos: Todo[];
  suggestedDueDateChanges: DueDateChangeSuggestionDto[];
}
