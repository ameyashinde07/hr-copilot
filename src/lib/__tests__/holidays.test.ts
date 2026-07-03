import { describe, expect, it } from 'vitest';
import { easterSunday, publicHolidays } from '../holidays';

describe('easterSunday', () => {
  it('computes known Easter dates', () => {
    expect(easterSunday(2024).toISOString().slice(0, 10)).toBe('2024-03-31');
    expect(easterSunday(2025).toISOString().slice(0, 10)).toBe('2025-04-20');
    expect(easterSunday(2026).toISOString().slice(0, 10)).toBe('2026-04-05');
  });
});

describe('publicHolidays', () => {
  it('returns the 11 Rheinland-Pfalz holidays sorted by date', () => {
    const holidays = publicHolidays(2026);
    expect(holidays).toHaveLength(11);
    const dates = holidays.map((holiday) => holiday.date);
    expect(dates).toEqual([...dates].sort());
  });

  it('includes movable feasts derived from Easter', () => {
    const holidays = publicHolidays(2026);
    const byName = Object.fromEntries(holidays.map((holiday) => [holiday.name, holiday.date]));
    expect(byName['Karfreitag (Good Friday)']).toBe('2026-04-03');
    expect(byName['Ostermontag (Easter Monday)']).toBe('2026-04-06');
    expect(byName['Christi Himmelfahrt (Ascension Day)']).toBe('2026-05-14');
    expect(byName['Fronleichnam (Corpus Christi)']).toBe('2026-06-04');
  });

  it('includes Corpus Christi and All Saints (RLP-specific)', () => {
    const names = publicHolidays(2030).map((holiday) => holiday.name);
    expect(names.some((name) => name.includes('Fronleichnam'))).toBe(true);
    expect(names.some((name) => name.includes('Allerheiligen'))).toBe(true);
  });
});
