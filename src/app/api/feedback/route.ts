import { NextRequest } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';

export const runtime = 'nodejs';

const bodySchema = z.object({
  messageId: z.number().int().positive(),
  rating: z.union([z.literal(1), z.literal(-1)]),
});

export async function POST(request: NextRequest) {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { messageId, rating } = parsed.data;
  const rows = await sql`
    update messages set feedback = ${rating}
    where id = ${messageId} and role = 'assistant'
    returning id
  `;
  if (rows.length === 0) {
    return Response.json({ error: 'Message not found' }, { status: 404 });
  }
  return Response.json({ ok: true });
}
