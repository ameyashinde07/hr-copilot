import { NextRequest } from 'next/server';
import { z } from 'zod';
import { runAgent } from '@/lib/agent';
import { sql } from '@/lib/db';
import type { SseEvent } from '@/lib/types';
import type { ToolContext } from '@/lib/tools';

export const runtime = 'nodejs';
export const maxDuration = 60;

const bodySchema = z.object({
  conversationId: z.string().uuid().optional(),
  employeeCode: z.string().max(20).optional(),
  message: z.string().min(1).max(2000),
});

const HISTORY_LIMIT = 12;

function sse(event: SseEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

export async function POST(request: NextRequest) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const { message, employeeCode } = parsed.data;

  let conversationId = parsed.data.conversationId;
  if (!conversationId) {
    const rows = await sql`insert into conversations default values returning id`;
    conversationId = rows[0].id as string;
  }

  const history = await sql`
    select role, content from (
      select role, content, created_at from messages
      where conversation_id = ${conversationId}
      order by created_at desc
      limit ${HISTORY_LIMIT}
    ) recent order by created_at asc
  `;

  await sql`
    insert into messages (conversation_id, role, content)
    values (${conversationId}, 'user', ${message})
  `;

  const context: ToolContext = {
    employeeCode: employeeCode ?? null,
    conversationId,
    retrieved: [],
  };

  const started = Date.now();
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: SseEvent) => controller.enqueue(encoder.encode(sse(event)));
      send({ type: 'conversation', conversationId: conversationId! });

      try {
        const agent = runAgent(
          [
            ...history.map((row) => ({
              role: row.role as 'user' | 'assistant',
              content: row.content as string,
            })),
            { role: 'user' as const, content: message },
          ],
          context,
        );

        let result = await agent.next();
        while (!result.done) {
          send(result.value);
          result = await agent.next();
        }

        const { answer, citations, toolsUsed } = result.value;
        const rows = await sql`
          insert into messages (conversation_id, role, content, citations, tools_used, latency_ms)
          values (
            ${conversationId}, 'assistant', ${answer},
            ${JSON.stringify(citations)}, ${JSON.stringify(toolsUsed)},
            ${Date.now() - started}
          )
          returning id
        `;
        send({ type: 'done', messageId: rows[0].id as number });
      } catch (error) {
        console.error('chat request failed', error);
        const message =
          (error as { status?: number }).status === 429
            ? 'The assistant is at capacity right now — please try again in a few minutes.'
            : 'Something went wrong. Please try again.';
        send({ type: 'error', message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
