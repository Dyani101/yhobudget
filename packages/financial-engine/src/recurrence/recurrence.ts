import { isMoneyCents, MoneyCents } from '../domain/money';
import {
  addDays,
  addMonthsFromAnchor,
  compareLocalDates,
  DateValueError,
  isLocalDate,
  LocalDate,
} from '../domain/value-types';

export type RecurrenceFrequency = 'weekly' | 'monthly' | 'annual';

export interface RecurrenceAmountChange {
  effectiveFrom: LocalDate;
  amountCents: MoneyCents;
}

export interface RecurrenceSchedule {
  scheduleId: string;
  frequency: RecurrenceFrequency;
  interval: number;
  startDate: LocalDate;
  endDate?: LocalDate;
  amountCents: MoneyCents;
  amountChanges: RecurrenceAmountChange[];
  skippedDates: LocalDate[];
  categoryId: string;
}

export interface ExpectedOccurrence {
  scheduleId: string;
  dueDate: LocalDate;
  amountCents: MoneyCents;
  categoryId: string;
}

export class RecurrenceValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecurrenceValidationError';
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAmountChange(value: unknown): value is RecurrenceAmountChange {
  return (
    isRecord(value) &&
    isLocalDate(value['effectiveFrom']) &&
    isMoneyCents(value['amountCents']) &&
    Number(value['amountCents']) > 0
  );
}

function validateSchedule(schedule: RecurrenceSchedule): void {
  if (
    !isNonEmptyString(schedule.scheduleId) ||
    !isNonEmptyString(schedule.categoryId) ||
    !['weekly', 'monthly', 'annual'].includes(schedule.frequency) ||
    !Number.isSafeInteger(schedule.interval) ||
    schedule.interval <= 0 ||
    !isLocalDate(schedule.startDate) ||
    (schedule.endDate !== undefined &&
      (!isLocalDate(schedule.endDate) ||
        compareLocalDates(schedule.endDate, schedule.startDate) < 0))
  ) {
    throw new RecurrenceValidationError('Recurrence schedule metadata is invalid.');
  }

  if (!isMoneyCents(schedule.amountCents) || schedule.amountCents <= 0) {
    throw new RecurrenceValidationError('Recurrence amount must be positive integer cents.');
  }

  if (
    !Array.isArray(schedule.skippedDates) ||
    !Array.from(schedule.skippedDates).every(isLocalDate)
  ) {
    throw new RecurrenceValidationError('Skipped recurrence dates must be valid local dates.');
  }
  if (new Set(schedule.skippedDates).size !== schedule.skippedDates.length) {
    throw new RecurrenceValidationError('Skipped recurrence dates must be unique.');
  }

  if (!Array.isArray(schedule.amountChanges)) {
    throw new RecurrenceValidationError('Recurrence amount changes must be an array.');
  }
  if (!Array.from(schedule.amountChanges).every(isAmountChange)) {
    throw new RecurrenceValidationError('Recurrence amount changes are invalid.');
  }

  let previousEffectiveDate: LocalDate | undefined;
  for (const change of [...schedule.amountChanges].sort((left, right) =>
    compareLocalDates(left.effectiveFrom, right.effectiveFrom),
  )) {
    if (
      !isLocalDate(change.effectiveFrom) ||
      compareLocalDates(change.effectiveFrom, schedule.startDate) < 0 ||
      (schedule.endDate !== undefined &&
        compareLocalDates(change.effectiveFrom, schedule.endDate) > 0) ||
      (previousEffectiveDate !== undefined && change.effectiveFrom === previousEffectiveDate)
    ) {
      throw new RecurrenceValidationError('Recurrence amount change dates are invalid.');
    }
    previousEffectiveDate = change.effectiveFrom;
  }
}

function occurrenceAt(schedule: RecurrenceSchedule, index: number): LocalDate {
  const intervalIndex = index * schedule.interval;
  if (!Number.isSafeInteger(intervalIndex)) {
    throw new RangeError('Recurrence interval exceeds the supported date range.');
  }
  switch (schedule.frequency) {
    case 'weekly':
      return addDays(schedule.startDate, intervalIndex * 7);
    case 'monthly':
      return addMonthsFromAnchor(schedule.startDate, intervalIndex);
    case 'annual':
      return addMonthsFromAnchor(schedule.startDate, intervalIndex * 12);
  }
}

export function evaluateRecurrence(
  schedule: RecurrenceSchedule,
  throughDate: LocalDate,
): ExpectedOccurrence[] {
  validateSchedule(schedule);
  if (!isLocalDate(throughDate)) {
    throw new RecurrenceValidationError('Evaluation date must be a valid local date.');
  }

  const skippedDates = new Set(schedule.skippedDates);
  const amountChanges = [...schedule.amountChanges].sort((left, right) =>
    compareLocalDates(left.effectiveFrom, right.effectiveFrom),
  );
  const occurrences: ExpectedOccurrence[] = [];
  let amountCents = schedule.amountCents;
  let nextChange = 0;

  for (let index = 0; ; index += 1) {
    let dueDate: LocalDate;
    try {
      dueDate = occurrenceAt(schedule, index);
    } catch (error: unknown) {
      if (error instanceof RangeError || error instanceof DateValueError) {
        break;
      }
      throw error;
    }

    if (
      compareLocalDates(dueDate, throughDate) > 0 ||
      (schedule.endDate !== undefined && compareLocalDates(dueDate, schedule.endDate) > 0)
    ) {
      break;
    }

    while (nextChange < amountChanges.length) {
      const change = amountChanges[nextChange];
      if (!change || compareLocalDates(change.effectiveFrom, dueDate) > 0) {
        break;
      }
      amountCents = change.amountCents;
      nextChange += 1;
    }

    if (!skippedDates.has(dueDate)) {
      occurrences.push({
        scheduleId: schedule.scheduleId,
        dueDate,
        amountCents,
        categoryId: schedule.categoryId,
      });
    }
  }

  return occurrences;
}
