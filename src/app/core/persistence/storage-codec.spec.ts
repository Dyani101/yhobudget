import { BudgetData, RecurringSchedule, Transaction } from '../../domain/models/budget.models';
import { createSampleData } from '../../domain/sample-data';
import { decodeStoredData, encodeStoredData, StoredDataError } from './storage-codec';

function expectInvalidData(data: BudgetData): void {
  expect(() => encodeStoredData(data)).toThrowError(StoredDataError);
}

function addRecurringSchedule(data: BudgetData, id = 'rent-schedule'): RecurringSchedule {
  const schedule: RecurringSchedule = {
    id,
    description: 'Monthly rent',
    amountCents: 950_000,
    categoryId: 'housing',
    frequency: 'monthly',
    interval: 1,
    startDate: '2026-01-01',
    nextPaymentDate: '2026-02-01',
    status: 'active',
  };
  data.recurringSchedules.push(schedule);
  return schedule;
}

function addRecurringOccurrence(
  data: BudgetData,
  scheduleId: string,
  transactionId: string,
  scheduledDate: Transaction['date'],
): void {
  const transaction = data.transactions.find((item) => item.id === 'sample-rent');
  if (!transaction) {
    throw new Error('Expected synthetic rent transaction.');
  }
  data.transactions.push({
    ...transaction,
    id: transactionId,
    date: scheduledDate,
    recurringOccurrence: { scheduleId, scheduledDate },
  });
}

describe('stored budget data codec', () => {
  it('round-trips the versioned data envelope', () => {
    const data = createSampleData(new Date(2026, 0, 10));

    expect(decodeStoredData(encodeStoredData(data))).toEqual(data);
  });

  it('rejects malformed JSON and unsupported schema versions explicitly', () => {
    expect(() => decodeStoredData('{')).toThrowError(
      expect.objectContaining({ reason: 'invalid-json' }),
    );
    expect(() => decodeStoredData('{"schemaVersion":2,"data":{}}')).toThrowError(
      expect.objectContaining({ reason: 'unsupported-version' }),
    );
  });

  it('requires recurring transactions to reference a schedule', () => {
    const data = createSampleData(new Date(2026, 0, 10));
    addRecurringOccurrence(data, 'missing-schedule', 'generated-rent', '2026-01-01');

    expectInvalidData(data);
  });

  it('rejects duplicate occurrences for the same schedule and date', () => {
    const data = createSampleData(new Date(2026, 0, 10));
    const schedule = addRecurringSchedule(data);
    addRecurringOccurrence(data, schedule.id, 'first-rent-occurrence', '2026-01-01');
    addRecurringOccurrence(data, schedule.id, 'duplicate-rent-occurrence', '2026-01-01');

    expectInvalidData(data);
  });

  it('allows occurrences on different dates or for different schedules', () => {
    const data = createSampleData(new Date(2026, 0, 10));
    const schedule = addRecurringSchedule(data);
    const otherSchedule = addRecurringSchedule(data, 'utilities-schedule');
    addRecurringOccurrence(data, schedule.id, 'january-rent', '2026-01-01');
    addRecurringOccurrence(data, schedule.id, 'february-rent', '2026-02-01');
    addRecurringOccurrence(data, otherSchedule.id, 'january-utilities', '2026-01-01');

    expect(decodeStoredData(encodeStoredData(data))).toEqual(data);
  });

  it('requires transaction type to match its category kind', () => {
    const incomeUsesExpenseCategory = createSampleData(new Date(2026, 0, 10));
    const income = incomeUsesExpenseCategory.transactions.find(
      (transaction) => transaction.type === 'income',
    );
    if (!income) {
      throw new Error('Expected synthetic income transaction.');
    }
    income.categoryId = 'housing';
    expectInvalidData(incomeUsesExpenseCategory);

    const expenseUsesIncomeCategory = createSampleData(new Date(2026, 0, 10));
    const expense = expenseUsesIncomeCategory.transactions.find(
      (transaction) => transaction.type === 'expense',
    );
    if (!expense) {
      throw new Error('Expected synthetic expense transaction.');
    }
    expense.categoryId = 'salary';
    expectInvalidData(expenseUsesIncomeCategory);
  });

  it('allows income and expenses in a category marked both', () => {
    const data = createSampleData(new Date(2026, 0, 10));
    const housing = data.categories.find((category) => category.id === 'housing');
    const income = data.transactions.find((transaction) => transaction.type === 'income');
    if (!housing || !income) {
      throw new Error('Expected synthetic categories and transactions.');
    }
    housing.kind = 'both';
    income.categoryId = housing.id;

    expect(decodeStoredData(encodeStoredData(data))).toEqual(data);
  });

  it('accepts Gregorian leap days and rejects impossible or zero-year dates', () => {
    const leapYear = createSampleData(new Date(2024, 1, 10));
    const leapDayTransaction = leapYear.transactions[0];
    if (!leapDayTransaction) {
      throw new Error('Expected synthetic transaction.');
    }
    leapDayTransaction.date = '2024-02-29';
    expect(decodeStoredData(encodeStoredData(leapYear))).toEqual(leapYear);

    const centuryLeapYear = createSampleData(new Date(2000, 1, 10));
    const centuryLeapDayTransaction = centuryLeapYear.transactions[0];
    if (!centuryLeapDayTransaction) {
      throw new Error('Expected synthetic transaction.');
    }
    centuryLeapDayTransaction.date = '2000-02-29';
    expect(decodeStoredData(encodeStoredData(centuryLeapYear))).toEqual(centuryLeapYear);

    for (const invalidDate of [
      '1900-02-29',
      '2023-02-29',
      '2026-02-30',
      '2026-04-31',
      '0000-01-01',
    ]) {
      const data = createSampleData(new Date(2026, 0, 10));
      const transaction = data.transactions[0];
      if (!transaction) {
        throw new Error('Expected synthetic transaction.');
      }
      expect(Reflect.set(transaction, 'date', invalidDate)).toBe(true);
      expectInvalidData(data);
    }
  });

  it('rejects negative zero, negative, fractional, non-finite, unsafe, and zero transaction amounts', () => {
    for (const amount of [
      -0,
      -1,
      12.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
      0,
    ]) {
      const data = createSampleData(new Date(2026, 0, 10));
      const transaction = data.transactions[0];
      if (!transaction) {
        throw new Error('Expected synthetic transaction.');
      }
      transaction.amountCents = amount;
      expectInvalidData(data);
    }
  });

  it('allows zero planned values and the largest safe integer amount', () => {
    const data = createSampleData(new Date(2026, 0, 10));
    const budget = data.budgets[0];
    if (!budget) {
      throw new Error('Expected synthetic budget.');
    }
    budget.plannedIncomeCents = Number.MAX_SAFE_INTEGER;
    budget.allocations[0]!.amountCents = 0;
    const income = data.transactions.find((transaction) => transaction.type === 'income');
    if (!income) {
      throw new Error('Expected synthetic income transaction.');
    }
    income.amountCents = Number.MAX_SAFE_INTEGER;

    expect(decodeStoredData(encodeStoredData(data))).toEqual(data);
  });
});
