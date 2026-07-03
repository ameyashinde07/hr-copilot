import { describe, expect, it } from 'vitest';
import { parseFailedToolCalls } from '../llm';

function groqError(failedGeneration: string) {
  return { error: { code: 'tool_use_failed', failed_generation: failedGeneration } };
}

describe('parseFailedToolCalls', () => {
  it('recovers a call with a space before the arguments', () => {
    const calls = parseFailedToolCalls(
      groqError('<function=search_hr_knowledge {"query": "sick note rules"} </function>'),
    );
    expect(calls).toHaveLength(1);
    expect(calls![0].name).toBe('search_hr_knowledge');
    expect(JSON.parse(calls![0].arguments)).toEqual({ query: 'sick note rules' });
  });

  it('recovers a call without whitespace', () => {
    const calls = parseFailedToolCalls(
      groqError('<function=get_public_holidays{"year": 2026}</function>'),
    );
    expect(calls![0].name).toBe('get_public_holidays');
    expect(JSON.parse(calls![0].arguments)).toEqual({ year: 2026 });
  });

  it('recovers multiple calls from one generation', () => {
    const calls = parseFailedToolCalls(
      groqError(
        '<function=search_hr_knowledge {"query": "a"}</function><function=get_leave_balance {}</function>',
      ),
    );
    expect(calls).toHaveLength(2);
    expect(calls!.map((call) => call.name)).toEqual(['search_hr_knowledge', 'get_leave_balance']);
  });

  it('skips fragments with invalid json arguments', () => {
    const calls = parseFailedToolCalls(groqError('<function=search_hr_knowledge {"query": broken}'));
    expect(calls).toBeNull();
  });

  it('ignores unrelated errors', () => {
    expect(parseFailedToolCalls(new Error('boom'))).toBeNull();
    expect(parseFailedToolCalls({ error: { code: 'rate_limited' } })).toBeNull();
  });
});
