import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Header from '../components/Header';
import { useTodos } from '../data/TodosContext';
import { aiApi } from '../api/ai';
import type { ChatSubjectType, DueDateChangeSuggestionDto, Todo } from '../model/types';

interface ChatMessageUi {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  isError?: boolean;
  createdTodos: Todo[];
  dueDateSuggestions: SuggestionUi[];
}

interface SuggestionUi extends DueDateChangeSuggestionDto {
  title: string;
  currentDueDate: string | null;
  isApplied: boolean;
}

let messageSeq = 0;
function nextId() {
  messageSeq += 1;
  return `m${messageSeq}`;
}

/**
 * Mirrors android-app's ui/dialog/DialogScreen.kt + DialogViewModel.kt —
 * one dialog per visit, no local history persisted (same reasoning as
 * AiRepository's doc comment: an AI reply is a live Bedrock call, not
 * offline-first data). `conversationId` threads a multi-turn exchange
 * server-side; losing it (navigating away and back) just starts a new
 * conversation on the next send.
 */
export default function DialogPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const subjectType = (searchParams.get('subjectType') as ChatSubjectType) || 'general';
  const subjectId = searchParams.get('subjectId');
  const subjectLabel = searchParams.get('subjectLabel') || 'General';
  const { getTodo, patchTodo, upsertLocal } = useTodos();

  const [messages, setMessages] = useState<ChatMessageUi[]>(() =>
    subjectType === 'planning'
      ? [{ id: nextId(), role: 'assistant', text: 'How many days would you like me to plan for?', createdTodos: [], dueDateSuggestions: [] }]
      : [],
  );
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function send() {
    const text = draft.trim();
    if (!text || isSending) return;
    setMessages((prev) => [...prev, { id: nextId(), role: 'user', text, createdTodos: [], dueDateSuggestions: [] }]);
    setDraft('');
    setIsSending(true);
    try {
      const result = await aiApi.sendChatMessage(subjectType, subjectId, conversationId, text);
      result.createdTodos.forEach((todo) => upsertLocal(todo));
      const suggestions: SuggestionUi[] = result.suggestedDueDateChanges
        .map((change) => {
          const todo = getTodo(change.todoId);
          if (!todo) return null;
          return { ...change, title: todo.title, currentDueDate: todo.dueDate ?? null, isApplied: false };
        })
        .filter((s): s is SuggestionUi => s != null);
      setConversationId(result.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          role: 'assistant',
          text: result.reply,
          createdTodos: result.createdTodos,
          dueDateSuggestions: suggestions,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          role: 'assistant',
          text: err instanceof Error ? err.message : 'Something went wrong',
          isError: true,
          createdTodos: [],
          dueDateSuggestions: [],
        },
      ]);
    } finally {
      setIsSending(false);
    }
  }

  async function acceptSuggestion(messageId: string, suggestion: SuggestionUi) {
    await patchTodo(suggestion.todoId, { dueDate: suggestion.newDueDate });
    setMessages((prev) =>
      prev.map((m) =>
        m.id !== messageId
          ? m
          : {
              ...m,
              dueDateSuggestions: m.dueDateSuggestions.map((s) =>
                s.todoId === suggestion.todoId ? { ...s, isApplied: true } : s,
              ),
            },
      ),
    );
  }

  return (
    <>
      <Header title={subjectLabel} onBack={() => navigate(-1)} />
      <div className="main-content" style={{ paddingBottom: 90 }}>
        {messages.length === 0 ? (
          <div className="empty-state">Ask anything — grounded in {subjectLabel.toLowerCase()}</div>
        ) : (
          <div className="chat-list">
            {messages.map((message) => (
              <div key={message.id}>
                <div className={`chat-bubble-row ${message.role === 'user' ? 'user' : ''}`}>
                  <div className={`chat-bubble ${message.role === 'user' ? 'user' : ''} ${message.isError ? 'error' : ''}`}>
                    {message.text}
                  </div>
                </div>
                {message.createdTodos.length > 0 && (
                  <div>
                    {message.createdTodos.map((todo) => (
                      <span key={todo.id} className="created-todo-chip" onClick={() => navigate(`/todos/${todo.id}`)}>
                        ✓ {todo.title}
                      </span>
                    ))}
                  </div>
                )}
                {message.dueDateSuggestions.map((suggestion) => (
                  <div key={suggestion.todoId} className="suggestion-card">
                    <strong>{suggestion.title}</strong>
                    <div>
                      {suggestion.currentDueDate
                        ? `Move to ${suggestion.newDueDate} (was ${suggestion.currentDueDate})`
                        : `Set due date to ${suggestion.newDueDate}`}
                    </div>
                    <div className="row-sub">{suggestion.rationale}</div>
                    <div className="row" style={{ marginTop: 8 }}>
                      {suggestion.isApplied ? (
                        <span className="chip disabled">Moved</span>
                      ) : (
                        <button className="btn small" onClick={() => acceptSuggestion(message.id, suggestion)}>
                          Accept
                        </button>
                      )}
                      <button className="btn small secondary" onClick={() => navigate(`/todos/${suggestion.todoId}`)}>
                        View todo
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
            <div ref={bottomRef} />
          </div>
        )}
      </div>
      <div className="chat-composer">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask something…"
          disabled={isSending}
          onKeyDown={(e) => {
            if (e.key === 'Enter') send();
          }}
        />
        <button className="btn" onClick={send} disabled={isSending || !draft.trim()}>
          {isSending ? '…' : 'Send'}
        </button>
      </div>
    </>
  );
}
