'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Citation, SseEvent } from '@/lib/types';

interface Employee {
  code: string;
  name: string;
  department: string;
}

interface UiMessage {
  id?: number;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  status?: string | null;
  feedback?: 1 | -1;
}

export function Chat({ employees }: { employees: Employee[] }) {
  const searchParams = useSearchParams();
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState(searchParams.get('q') ?? '');
  const [employeeCode, setEmployeeCode] = useState(employees[0]?.code ?? '');
  const [busy, setBusy] = useState(false);
  const conversationRef = useRef<string | undefined>(undefined);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  async function send() {
    const message = input.trim();
    if (!message || busy) return;

    setInput('');
    setBusy(true);
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: message },
      { role: 'assistant', content: '', status: 'Thinking' },
    ]);

    const updateAssistant = (patch: (message: UiMessage) => UiMessage) => {
      setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = patch(next[next.length - 1]);
        return next;
      });
    };

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          conversationId: conversationRef.current,
          employeeCode: employeeCode || undefined,
        }),
      });
      if (!response.ok || !response.body) {
        throw new Error(`request failed: ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf('\n\n');

          if (!frame.startsWith('data: ')) continue;
          const event = JSON.parse(frame.slice(6)) as SseEvent;

          switch (event.type) {
            case 'conversation':
              conversationRef.current = event.conversationId;
              break;
            case 'tool':
              updateAssistant((current) => ({ ...current, status: event.label }));
              break;
            case 'token':
              updateAssistant((current) => ({
                ...current,
                status: null,
                content: current.content + event.value,
              }));
              break;
            case 'citations':
              updateAssistant((current) => ({ ...current, citations: event.citations }));
              break;
            case 'done':
              updateAssistant((current) => ({ ...current, id: event.messageId, status: null }));
              break;
            case 'error':
              updateAssistant((current) => ({
                ...current,
                status: null,
                content: current.content || event.message,
              }));
              break;
          }
        }
      }
    } catch (error) {
      console.error(error);
      updateAssistant((current) => ({
        ...current,
        status: null,
        content: current.content || 'Connection problem — please try again.',
      }));
    } finally {
      setBusy(false);
    }
  }

  async function rate(index: number, rating: 1 | -1) {
    const message = messages[index];
    if (!message.id) return;
    setMessages((prev) =>
      prev.map((entry, i) => (i === index ? { ...entry, feedback: rating } : entry)),
    );
    await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId: message.id, rating }),
    }).catch(() => undefined);
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col overflow-hidden px-4">
      <div className="flex items-center justify-between gap-4 py-3">
        <p className="text-xs uppercase tracking-widest text-muted">HR Assistant</p>
        <label className="flex items-center gap-2 text-xs text-muted">
          Demo as
          <select
            value={employeeCode}
            onChange={(event) => setEmployeeCode(event.target.value)}
            className="rounded border border-ink/15 bg-white px-2 py-1 text-xs text-ink"
          >
            {employees.length === 0 && <option value="">No employees seeded</option>}
            {employees.map((employee) => (
              <option key={employee.code} value={employee.code}>
                {employee.name} · {employee.department}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto pb-6 pt-2">
        {messages.length === 0 && (
          <div className="mt-16 text-center text-sm text-muted">
            <p className="text-2xl font-semibold text-ink">How can I help?</p>
            <p className="mt-2">
              Ask about vacation, sick leave, remote work, benefits, travel expenses — in
              English or German.
            </p>
          </div>
        )}

        {messages.map((message, index) => (
          <div key={index} className={message.role === 'user' ? 'flex justify-end' : 'flex'}>
            <div
              className={
                message.role === 'user'
                  ? 'max-w-[85%] rounded-2xl rounded-br-sm bg-ink px-4 py-2.5 text-sm text-white'
                  : 'max-w-[85%] rounded-2xl rounded-bl-sm bg-paper px-4 py-2.5 text-sm'
              }
            >
              {message.status && (
                <p className="flex items-center gap-2 text-muted">
                  <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-accent" />
                  {message.status}…
                </p>
              )}
              <div className="prose-answer whitespace-pre-wrap">
                {message.role === 'assistant'
                  ? // Citation markers are rendered as source chips below, not inline.
                    message.content.replace(/\s?\[[a-z0-9-]+\]/g, '')
                  : message.content}
              </div>

              {message.citations && message.citations.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5 border-t border-ink/10 pt-2">
                  {message.citations.map((citation) => (
                    <a
                      key={citation.slug}
                      href={`/knowledge#${citation.slug}`}
                      className="rounded-full border border-ink/15 px-2.5 py-0.5 text-[11px] text-muted transition hover:border-accent hover:text-ink"
                    >
                      {citation.title}
                    </a>
                  ))}
                </div>
              )}

              {message.role === 'assistant' && message.id && (
                <div className="mt-2 flex gap-2 text-xs text-muted">
                  <button
                    onClick={() => rate(index, 1)}
                    aria-label="Helpful"
                    className={message.feedback === 1 ? 'text-accent' : 'hover:text-ink'}
                  >
                    Helpful
                  </button>
                  <span>·</span>
                  <button
                    onClick={() => rate(index, -1)}
                    aria-label="Not helpful"
                    className={message.feedback === -1 ? 'text-accent' : 'hover:text-ink'}
                  >
                    Not helpful
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        className="sticky bottom-0 flex gap-2 border-t border-ink/10 bg-white py-4"
      >
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Ask an HR question…"
          maxLength={2000}
          className="flex-1 rounded-full border border-ink/15 px-5 py-3 text-sm outline-none transition focus:border-ink"
        />
        <button type="submit" disabled={busy || !input.trim()} className="btn-primary rounded-full">
          Send
        </button>
      </form>
    </main>
  );
}
