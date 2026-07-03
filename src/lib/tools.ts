import type OpenAI from 'openai';
import { z } from 'zod';
import { sql } from './db';
import { publicHolidays } from './holidays';
import { searchKnowledgeBase } from './retrieval';
import type { RetrievedChunk } from './types';

export const toolDefinitions: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'search_hr_knowledge',
      description:
        'Search the company HR knowledge base (policies, guides, benefits). Always use this before answering policy questions.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'A focused search query, e.g. "parental leave duration"',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_leave_balance',
      description:
        "Look up the current employee's vacation and sick leave balance for this year.",
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_public_holidays',
      description:
        'List public holidays for a given year at the company location (Rheinland-Pfalz, Germany).',
      parameters: {
        type: 'object',
        properties: {
          year: { type: 'integer', description: 'Four-digit year, e.g. 2026' },
        },
        required: ['year'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_hr_ticket',
      description:
        'Escalate to the HR team by creating a ticket. Use when the question needs a human decision, involves personal circumstances, or the knowledge base has no answer.',
      parameters: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: ['payroll', 'leave', 'benefits', 'workplace', 'contract', 'other'],
          },
          summary: {
            type: 'string',
            description: 'One or two sentences describing the request for the HR team.',
          },
        },
        required: ['category', 'summary'],
      },
    },
  },
];

export const toolLabels: Record<string, string> = {
  search_hr_knowledge: 'Searching HR knowledge base',
  get_leave_balance: 'Looking up leave balance',
  get_public_holidays: 'Checking public holidays',
  create_hr_ticket: 'Creating HR ticket',
};

const searchArgs = z.object({ query: z.string().min(1) });
const holidayArgs = z.object({ year: z.number().int().min(2000).max(2100) });
const ticketArgs = z.object({
  category: z.enum(['payroll', 'leave', 'benefits', 'workplace', 'contract', 'other']),
  summary: z.string().min(5).max(500),
});

export interface ToolContext {
  employeeCode: string | null;
  conversationId: string | null;
  /** Chunks retrieved during this turn, collected for citation rendering. */
  retrieved: RetrievedChunk[];
}

export async function executeTool(
  name: string,
  rawArgs: string,
  context: ToolContext,
): Promise<string> {
  try {
    switch (name) {
      case 'search_hr_knowledge': {
        const { query } = searchArgs.parse(JSON.parse(rawArgs || '{}'));
        const chunks = await searchKnowledgeBase(query);
        context.retrieved.push(...chunks);
        if (chunks.length === 0) {
          return 'No matching policy found in the knowledge base.';
        }
        return chunks
          .map((chunk) => `[source: ${chunk.documentSlug}]\n${chunk.content}`)
          .join('\n\n---\n\n');
      }
      case 'get_leave_balance': {
        if (!context.employeeCode) {
          return 'No employee is selected in this demo session, so no balance is available.';
        }
        const rows = await sql`
          select name, annual_leave_days, leave_taken, sick_days_taken
          from employees where employee_code = ${context.employeeCode}
        `;
        if (rows.length === 0) {
          return `No employee found with code ${context.employeeCode}.`;
        }
        const employee = rows[0];
        const remaining = Number(employee.annual_leave_days) - Number(employee.leave_taken);
        return JSON.stringify({
          name: employee.name,
          annualEntitlementDays: Number(employee.annual_leave_days),
          vacationTakenDays: Number(employee.leave_taken),
          vacationRemainingDays: remaining,
          sickDaysThisYear: Number(employee.sick_days_taken),
        });
      }
      case 'get_public_holidays': {
        const { year } = holidayArgs.parse(JSON.parse(rawArgs || '{}'));
        return JSON.stringify(publicHolidays(year));
      }
      case 'create_hr_ticket': {
        const { category, summary } = ticketArgs.parse(JSON.parse(rawArgs || '{}'));
        const rows = await sql`
          insert into tickets (conversation_id, category, summary)
          values (${context.conversationId}, ${category}, ${summary})
          returning id
        `;
        return `Ticket #${rows[0].id} created for the HR team (category: ${category}). They typically respond within two business days.`;
      }
      default:
        return `Unknown tool: ${name}`;
    }
  } catch (error) {
    console.error(`tool ${name} failed`, error);
    return `The ${name} tool failed. Answer with what you know, or offer to create an HR ticket instead.`;
  }
}
