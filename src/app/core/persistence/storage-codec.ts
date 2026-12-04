import {
  BudgetData,
  LocalDate,
  MonthKey,
  StoredBudgetDataV1,
} from '../../domain/models/budget.models';

export class StoredDataError extends Error {
  constructor(
    message: string,
    readonly reason: 'invalid-json' | 'unsupported-version' | 'invalid-data',
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'StoredDataError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isEntityId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isMoneyCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [yearText, monthText, dayText] = value.split('-');
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isMonthKey(value: unknown): value is MonthKey {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

function hasUniqueValues<T>(values: T[]): boolean {
  return new Set(values).size === values.length;
}

export function isBudgetData(value: unknown): value is BudgetData {
  if (!isRecord(value)) {
    return false;
  }
  const { categories, budgets, transactions, recurringSchedules } = value;
  if (
    !Array.isArray(categories) ||
    !Array.isArray(budgets) ||
    !Array.isArray(transactions) ||
    !Array.isArray(recurringSchedules)
  ) {
    return false;
  }

  if (
    !categories.every(
      (category) =>
        isRecord(category) &&
        isEntityId(category['id']) &&
        typeof category['name'] === 'string' &&
        category['name'].trim().length > 0 &&
        ['income', 'expense', 'both'].includes(String(category['kind'])) &&
        typeof category['archived'] === 'boolean',
    )
  ) {
    return false;
  }

  const categoryIds = categories.map((category) => (category as Record<string, unknown>)['id']);
  if (!hasUniqueValues(categoryIds)) {
    return false;
  }

  if (
    !budgets.every(
      (budget) =>
        isRecord(budget) &&
        isMonthKey(budget['month']) &&
        isMoneyCents(budget['plannedIncomeCents']) &&
        Array.isArray(budget['allocations']) &&
        budget['allocations'].every(
          (allocation) =>
            isRecord(allocation) &&
            isEntityId(allocation['categoryId']) &&
            categoryIds.includes(allocation['categoryId']) &&
            isMoneyCents(allocation['amountCents']),
        ) &&
        hasUniqueValues(
          budget['allocations'].map((allocation) =>
            (allocation as Record<string, unknown>)['categoryId'],
          ),
        ),
    )
  ) {
    return false;
  }

  if (!hasUniqueValues(budgets.map((budget) => (budget as Record<string, unknown>)['month']))) {
    return false;
  }

  if (
    !transactions.every((transaction) => {
      if (
        !isRecord(transaction) ||
        !isEntityId(transaction['id']) ||
        typeof transaction['description'] !== 'string' ||
        transaction['description'].trim().length === 0 ||
        !isMoneyCents(transaction['amountCents']) ||
        !isLocalDate(transaction['date']) ||
        !categoryIds.includes(transaction['categoryId']) ||
        !['income', 'expense'].includes(String(transaction['type']))
      ) {
        return false;
      }

      const occurrence = transaction['recurringOccurrence'];
      return (
        occurrence === undefined ||
        (isRecord(occurrence) &&
          isEntityId(occurrence['scheduleId']) &&
          isLocalDate(occurrence['scheduledDate']))
      );
    })
  ) {
    return false;
  }

  if (
    !hasUniqueValues(
      transactions.map((transaction) => (transaction as Record<string, unknown>)['id']),
    )
  ) {
    return false;
  }

  if (
    !recurringSchedules.every(
      (schedule) =>
        isRecord(schedule) &&
        isEntityId(schedule['id']) &&
        typeof schedule['description'] === 'string' &&
        schedule['description'].trim().length > 0 &&
        isMoneyCents(schedule['amountCents']) &&
        categoryIds.includes(schedule['categoryId']) &&
        ['weekly', 'monthly'].includes(String(schedule['frequency'])) &&
        Number.isSafeInteger(schedule['interval']) &&
        Number(schedule['interval']) > 0 &&
        isLocalDate(schedule['startDate']) &&
        isLocalDate(schedule['nextPaymentDate']) &&
        schedule['nextPaymentDate'] >= schedule['startDate'] &&
        ['active', 'paused', 'cancelled'].includes(String(schedule['status'])),
    )
  ) {
    return false;
  }

  return hasUniqueValues(
    recurringSchedules.map((schedule) => (schedule as Record<string, unknown>)['id']),
  );
}

export function decodeStoredData(raw: string): BudgetData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error: unknown) {
    throw new StoredDataError('Saved budget data is not valid JSON.', 'invalid-json', {
      cause: error,
    });
  }

  if (!isRecord(parsed) || parsed['schemaVersion'] !== 1) {
    throw new StoredDataError(
      'Saved budget data uses an unsupported version. Your data has not been changed.',
      'unsupported-version',
    );
  }

  if (!isBudgetData(parsed['data'])) {
    throw new StoredDataError(
      'Saved budget data is incomplete or invalid. Your data has not been changed.',
      'invalid-data',
    );
  }

  return parsed['data'];
}

export function encodeStoredData(data: BudgetData): string {
  if (!isBudgetData(data)) {
    throw new StoredDataError(
      'Budget data failed validation and was not saved.',
      'invalid-data',
    );
  }

  const stored: StoredBudgetDataV1 = { schemaVersion: 1, data };
  return JSON.stringify(stored);
}
