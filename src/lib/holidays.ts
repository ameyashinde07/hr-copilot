export interface Holiday {
  date: string; // ISO yyyy-mm-dd
  name: string;
}

/** Anonymous Gregorian algorithm for Easter Sunday. */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = March, 4 = April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Public holidays for Rheinland-Pfalz, where the company is based.
 * Fixed-date holidays plus the Easter-relative movable feasts.
 */
export function publicHolidays(year: number): Holiday[] {
  const easter = easterSunday(year);
  const holidays: Holiday[] = [
    { date: `${year}-01-01`, name: 'Neujahr (New Year)' },
    { date: iso(addDays(easter, -2)), name: 'Karfreitag (Good Friday)' },
    { date: iso(addDays(easter, 1)), name: 'Ostermontag (Easter Monday)' },
    { date: `${year}-05-01`, name: 'Tag der Arbeit (Labour Day)' },
    { date: iso(addDays(easter, 39)), name: 'Christi Himmelfahrt (Ascension Day)' },
    { date: iso(addDays(easter, 50)), name: 'Pfingstmontag (Whit Monday)' },
    { date: iso(addDays(easter, 60)), name: 'Fronleichnam (Corpus Christi)' },
    { date: `${year}-10-03`, name: 'Tag der Deutschen Einheit (German Unity Day)' },
    { date: `${year}-11-01`, name: 'Allerheiligen (All Saints)' },
    { date: `${year}-12-25`, name: '1. Weihnachtstag (Christmas Day)' },
    { date: `${year}-12-26`, name: '2. Weihnachtstag (Boxing Day)' },
  ];
  return holidays.sort((a, b) => a.date.localeCompare(b.date));
}
