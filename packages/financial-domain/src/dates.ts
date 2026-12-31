/**
 * Calendar-date arithmetic on `YYYY-MM-DD` strings. Financial due dates are calendar dates, not
 * instants, so time zones only matter once: when deciding which date "today" is for a user.
 */
export type ISODate = string;
export type MonthKey = string;

export type Frequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY' | 'CUSTOM';

export interface Schedule {
  frequency: Frequency;
  /** Required when frequency is CUSTOM. */
  intervalDays?: number | null;
  startDate: ISODate;
  endDate?: ISODate | null;
}

const DAY_MS = 86_400_000;
const pad = (value: number, size = 2) => String(value).padStart(size, '0');
const toMs = (date: ISODate): number => {
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(ms)) throw new RangeError(`Invalid date: ${date}`);
  return ms;
};
const fromMs = (ms: number): ISODate => new Date(ms).toISOString().slice(0, 10);

export function todayIn(timeZone: string, now: Date = new Date()): ISODate {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}
export const addDays = (date: ISODate, days: number): ISODate => fromMs(toMs(date) + days * DAY_MS);
export const daysBetween = (from: ISODate, to: ISODate): number => Math.round((toMs(to) - toMs(from)) / DAY_MS);
export const monthOf = (date: ISODate): MonthKey => date.slice(0, 7);
export const startOfMonth = (month: MonthKey): ISODate => `${month}-01`;
export function daysInMonth(month: MonthKey): number {
  const [year, monthNumber] = splitMonth(month);
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
}
export const endOfMonth = (month: MonthKey): ISODate => `${month}-${pad(daysInMonth(month))}`;
export function addMonths(month: MonthKey, count: number): MonthKey {
  const [year, monthNumber] = splitMonth(month);
  const index = year * 12 + (monthNumber - 1) + count;
  return `${pad(Math.floor(index / 12), 4)}-${pad((index % 12) + 1)}`;
}
export function monthsBetween(from: MonthKey, to: MonthKey): number {
  const [fromYear, fromMonth] = splitMonth(from);
  const [toYear, toMonth] = splitMonth(to);
  return (toYear - fromYear) * 12 + (toMonth - fromMonth);
}
function splitMonth(month: MonthKey): [number, number] {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) throw new RangeError(`Invalid month: ${month}`);
  return [Number(match[1]), Number(match[2])];
}

/** Keeps the anchor day (31 Jan → 28 Feb → 31 Mar) instead of drifting to the shortest month. */
function monthlyOccurrence(startDate: ISODate, months: number): ISODate {
  const month = addMonths(monthOf(startDate), months);
  return `${month}-${pad(Math.min(Number(startDate.slice(8)), daysInMonth(month)))}`;
}

/** Every date on which the schedule falls within [from, to], inclusive. */
export function occurrences(schedule: Schedule, from: ISODate, to: ISODate): ISODate[] {
  const lower = schedule.startDate > from ? schedule.startDate : from;
  const upper = schedule.endDate && schedule.endDate < to ? schedule.endDate : to;
  if (lower > upper) return [];
  const result: ISODate[] = [];
  const stepMonths = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[schedule.frequency as string];
  if (stepMonths) {
    let index = Math.max(0, Math.floor(monthsBetween(monthOf(schedule.startDate), monthOf(lower)) / stepMonths));
    for (;;) {
      const date = monthlyOccurrence(schedule.startDate, index * stepMonths);
      if (date > upper) return result;
      if (date >= lower) result.push(date);
      index += 1;
    }
  }
  const stepDays = schedule.frequency === 'DAILY' ? 1 : schedule.frequency === 'WEEKLY' ? 7 : schedule.intervalDays;
  if (!stepDays || stepDays < 1 || !Number.isInteger(stepDays)) {
    throw new RangeError('A custom schedule needs a whole number of days of at least 1');
  }
  const skipped = Math.ceil(daysBetween(schedule.startDate, lower) / stepDays);
  for (let date = addDays(schedule.startDate, skipped * stepDays); date <= upper; date = addDays(date, stepDays)) {
    result.push(date);
  }
  return result;
}
