declare const localDateBrand: unique symbol;
declare const instantBrand: unique symbol;

export type LocalDate = string & { readonly [localDateBrand]: 'LocalDate' };
export type Instant = string & { readonly [instantBrand]: 'Instant' };

export class DateValueError extends Error {
  constructor(value: unknown, kind: 'date' | 'instant') {
    super(`Invalid ${kind} value: ${String(value)}`);
    this.name = 'DateValueError';
  }
}

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || year < 1 || year > 9999 || month < 1 || month > 12) {
    throw new DateValueError(`${year}-${month}`, 'date');
  }
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== 'string') {
    return false;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) {
    return false;
  }
  return day <= daysInMonth(year, month);
}

export function localDate(value: string): LocalDate {
  if (!isLocalDate(value)) {
    throw new DateValueError(value, 'date');
  }
  return value;
}

export function localDateFromParts(year: number, month: number, day: number): LocalDate {
  const value = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return localDate(value);
}

export function localDateFromDate(date: Date): LocalDate {
  if (!Number.isFinite(date.getTime())) {
    throw new DateValueError(date, 'date');
  }
  return localDateFromParts(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function compareLocalDates(left: LocalDate, right: LocalDate): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function addDays(date: LocalDate, amount: number): LocalDate {
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError('Day offset must be a safe integer.');
  }
  const [yearText, monthText, dayText] = date.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const targetDay = day + amount;
  if (!Number.isSafeInteger(targetDay)) {
    throw new RangeError('Day offset exceeds the supported date range.');
  }
  const result = new Date(0);
  result.setUTCHours(0, 0, 0, 0);
  result.setUTCFullYear(year, month - 1, targetDay);
  return localDateFromParts(result.getUTCFullYear(), result.getUTCMonth() + 1, result.getUTCDate());
}

export function addMonthsFromAnchor(anchor: LocalDate, monthOffset: number): LocalDate {
  if (!Number.isSafeInteger(monthOffset)) {
    throw new RangeError('Month offset must be a safe integer.');
  }
  const [yearText, monthText, dayText] = anchor.split('-');
  const anchorYear = Number(yearText);
  const anchorMonth = Number(monthText);
  const anchorDay = Number(dayText);
  const monthIndex = anchorYear * 12 + (anchorMonth - 1) + monthOffset;
  if (!Number.isSafeInteger(monthIndex)) {
    throw new RangeError('Month offset exceeds the supported date range.');
  }
  const year = Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  const day = Math.min(anchorDay, daysInMonth(year, month));
  return localDateFromParts(year, month, day);
}

export function isInstant(value: unknown): value is Instant {
  if (typeof value !== 'string') {
    return false;
  }
  const match = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)\.(\d{3})Z$/.exec(value);
  if (!match || !isLocalDate(match[1])) {
    return false;
  }
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

export function instant(value: string): Instant {
  if (!isInstant(value)) {
    throw new DateValueError(value, 'instant');
  }
  return value;
}

export function instantFromDate(date: Date): Instant {
  if (!Number.isFinite(date.getTime())) {
    throw new DateValueError(date, 'instant');
  }
  return instant(date.toISOString());
}
