import {
  BudgetAllocation,
  BudgetData,
  Category,
  LocalDate,
  MonthKey,
  MonthlyBudget,
  RecurringOccurrence,
  RecurringSchedule,
  StoredBudgetDataV1,
  Transaction,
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

function isMoneyCents(value: unknown, allowZero = true): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    !Object.is(value, -0) &&
    value >= 0 &&
    (allowZero || value > 0)
  );
}

function isLocalDate(value: unknown): value is LocalDate {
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

  const daysInMonth = [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const lastDay = month === 2 ? (isLeapYear ? 29 : 28) : daysInMonth;
  return lastDay !== undefined && day <= lastDay;
}

function isMonthKey(value: unknown): value is MonthKey {
  return (
    typeof value === 'string' &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(value) &&
    Number(value.slice(0, 4)) >= 1
  );
}

function hasUniqueValues<T>(values: T[]): boolean {
  return new Set(values).size === values.length;
}

function isCategory(value: unknown): value is Category {
  return (
    isRecord(value) &&
    isEntityId(value['id']) &&
    typeof value['name'] === 'string' &&
    value['name'].trim().length > 0 &&
    (value['kind'] === 'income' || value['kind'] === 'expense' || value['kind'] === 'both') &&
    typeof value['archived'] === 'boolean'
  );
}

function isBudgetAllocation(value: unknown): value is BudgetAllocation {
  return isRecord(value) && isEntityId(value['categoryId']) && isMoneyCents(value['amountCents']);
}

function isMonthlyBudget(value: unknown): value is MonthlyBudget {
  return (
    isRecord(value) &&
    isMonthKey(value['month']) &&
    isMoneyCents(value['plannedIncomeCents']) &&
    Array.isArray(value['allocations']) &&
    value['allocations'].every(isBudgetAllocation) &&
    hasUniqueValues(value['allocations'].map((allocation) => allocation.categoryId))
  );
}

function isRecurringOccurrence(value: unknown): value is RecurringOccurrence {
  return isRecord(value) && isEntityId(value['scheduleId']) && isLocalDate(value['scheduledDate']);
}

function isTransaction(value: unknown): value is Transaction {
  if (
    !isRecord(value) ||
    !isEntityId(value['id']) ||
    typeof value['description'] !== 'string' ||
    value['description'].trim().length === 0 ||
    (value['type'] !== 'income' && value['type'] !== 'expense') ||
    !isMoneyCents(value['amountCents'], false) ||
    !isLocalDate(value['date']) ||
    !isEntityId(value['categoryId'])
  ) {
    return false;
  }

  const occurrence = value['recurringOccurrence'];
  return occurrence === undefined || isRecurringOccurrence(occurrence);
}

function isRecurringSchedule(value: unknown): value is RecurringSchedule {
  return (
    isRecord(value) &&
    isEntityId(value['id']) &&
    typeof value['description'] === 'string' &&
    value['description'].trim().length > 0 &&
    isMoneyCents(value['amountCents'], false) &&
    isEntityId(value['categoryId']) &&
    (value['frequency'] === 'weekly' || value['frequency'] === 'monthly') &&
    Number.isSafeInteger(value['interval']) &&
    Number(value['interval']) > 0 &&
    isLocalDate(value['startDate']) &&
    isLocalDate(value['nextPaymentDate']) &&
    value['nextPaymentDate'] >= value['startDate'] &&
    (value['status'] === 'active' ||
      value['status'] === 'paused' ||
      value['status'] === 'cancelled')
  );
}

export function isBudgetData(value: unknown): value is BudgetData {
  if (
    !isRecord(value) ||
    !Array.isArray(value['categories']) ||
    !Array.isArray(value['budgets']) ||
    !Array.isArray(value['transactions']) ||
    !Array.isArray(value['recurringSchedules'])
  ) {
    return false;
  }

  const categories: unknown[] = value['categories'];
  const budgets: unknown[] = value['budgets'];
  const transactions: unknown[] = value['transactions'];
  const recurringSchedules: unknown[] = value['recurringSchedules'];

  if (
    !categories.every(isCategory) ||
    !budgets.every(isMonthlyBudget) ||
    !transactions.every(isTransaction) ||
    !recurringSchedules.every(isRecurringSchedule)
  ) {
    return false;
  }

  const typedCategories = categories as Category[];
  const typedBudgets = budgets as MonthlyBudget[];
  const typedTransactions = transactions as Transaction[];
  const typedSchedules = recurringSchedules as RecurringSchedule[];

  const categoryKinds = new Map(typedCategories.map(({ id, kind }) => [id, kind]));
  const scheduleIds = new Set(typedSchedules.map((schedule) => schedule.id));

  if (
    !hasUniqueValues(typedCategories.map((category) => category.id)) ||
    !hasUniqueValues(typedBudgets.map((budget) => budget.month)) ||
    !hasUniqueValues(typedTransactions.map((transaction) => transaction.id)) ||
    !hasUniqueValues(typedSchedules.map((schedule) => schedule.id))
  ) {
    return false;
  }

  if (
    !typedBudgets.every((budget) =>
      budget.allocations.every((allocation) => categoryKinds.has(allocation.categoryId)),
    ) ||
    !typedSchedules.every((schedule) => categoryKinds.has(schedule.categoryId))
  ) {
    return false;
  }

  const occurrenceKeys: string[] = [];
  for (const transaction of typedTransactions) {
    const categoryKind = categoryKinds.get(transaction.categoryId);
    if (
      categoryKind === undefined ||
      (transaction.type === 'income' && categoryKind === 'expense') ||
      (transaction.type === 'expense' && categoryKind === 'income')
    ) {
      return false;
    }

    const occurrence = transaction.recurringOccurrence;
    if (!occurrence) {
      continue;
    }
    if (!scheduleIds.has(occurrence.scheduleId)) {
      return false;
    }

    occurrenceKeys.push(JSON.stringify([occurrence.scheduleId, occurrence.scheduledDate]));
  }

  return hasUniqueValues(occurrenceKeys);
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
    throw new StoredDataError('Budget data failed validation and was not saved.', 'invalid-data');
  }

  const stored: StoredBudgetDataV1 = { schemaVersion: 1, data };
  return JSON.stringify(stored);
}
