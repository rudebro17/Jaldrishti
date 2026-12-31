import React, { useState } from 'react';
import { Button, Card, ErrorState, StatusChip } from '../components/kit/index.js';
import { requestChat, type ChatTurn } from '../lib/api.js';

const QUICK_CHIPS = [
  'Is it safe to feed right now?',
  'Why did the air pump turn on recently?',
  'Explain my current ammonia risk in simple Hindi/Hinglish',
  'What should I do if DO keeps dropping tonight?',
] as const;

interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  emergency?: boolean;
  usedContext?: Record<string, unknown>;
}

export interface AssistantPageProps {
  nodeId: string;
  apiBaseUrl: string;
  getIdToken: (() => Promise<string | null>) | null;
}

export const AssistantPage: React.FC<AssistantPageProps> = ({
  nodeId,
  apiBaseUrl,
  getIdToken,
}) => {
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedContextId, setExpandedContextId] = useState<string | null>(null);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setError(null);

    if (!getIdToken) {
      setError('Sign in first to use JalDrishti Sahayak.');
      return;
    }

    const token = await getIdToken();
    if (!token) {
      setError('Sign in first to use JalDrishti Sahayak.');
      return;
    }

    const userItem: ChatItem = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const historyForApi: ChatTurn[] = messages.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setMessages((prev) => [...prev, userItem]);
    setInput('');
    setLoading(true);

    try {
      const res = await requestChat(apiBaseUrl, token, {
        node_id: nodeId,
        message: trimmed,
        history: historyForApi,
      });
      const assistantItem: ChatItem = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.reply,
        emergency: res.emergency,
        usedContext: res.used_context,
      };
      setMessages((prev) => [...prev, assistantItem]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
          JalDrishti Sahayak
        </h1>
        <p className="text-xs text-[var(--text-secondary)]">
          Tank-specific assistant for <strong>{nodeId}</strong> (English, Hindi, Hinglish). Reads
          live telemetry on the server; never controls relays.
        </p>
      </div>

      {/* Quick Prompt Chips */}
      <div className="flex flex-wrap gap-2">
        {QUICK_CHIPS.map((chip) => (
          <Button
            key={chip}
            variant="secondary"
            size="sm"
            disabled={loading}
            onClick={() => void sendMessage(chip)}
          >
            {chip}
          </Button>
        ))}
      </div>

      {error && <ErrorState title="Assistant error" message={error} />}

      {/* Chat Thread */}
      <Card title="Conversation" subtitle="History sent to server is capped at 10 messages.">
        <div className="flex flex-col gap-3">
          {messages.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              Ask a question about feeding safety, ammonia risk, DO trends, or relay actions.
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col gap-2 rounded-lg border p-3 text-xs ${
                  m.role === 'user'
                    ? 'border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]'
                    : m.emergency
                      ? 'border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-semibold uppercase tracking-wider text-[10px]">
                    {m.role === 'user' ? 'You' : 'Sahayak'}
                  </span>
                  {m.emergency && <StatusChip tone="critical" label="Emergency" />}
                </div>
                <p className="whitespace-pre-wrap leading-relaxed text-[var(--text-primary)]">
                  {m.content}
                </p>

                {m.usedContext && (
                  <div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setExpandedContextId(expandedContextId === m.id ? null : m.id)
                      }
                    >
                      {expandedContextId === m.id ? 'Hide Data used' : 'Data used'}
                    </Button>
                    {expandedContextId === m.id && (
                      <pre className="mt-2 max-h-60 overflow-auto rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 font-mono text-[11px]">
                        {JSON.stringify(m.usedContext, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            ))
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="mt-2 flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
              placeholder="Ask in English, Hindi, or Hinglish..."
              aria-label="Message to JalDrishti Sahayak"
              className="flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
            <Button type="submit" variant="primary" loading={loading} disabled={!input.trim()}>
              Send
            </Button>
          </form>
        </div>
      </Card>
    </div>
  );
};
