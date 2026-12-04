import { createSampleData } from './sample-data';

describe('createSampleData', () => {
  it('creates synthetic data for the supplied local month using integer cents', () => {
    const data = createSampleData(new Date(2026, 1, 15));

    expect(data.budgets[0]?.month).toBe('2026-02');
    expect(data.categories.map((category) => category.name)).toContain('Groceries');
    expect(data.transactions.every((transaction) => Number.isSafeInteger(transaction.amountCents))).toBe(
      true,
    );
    expect(data.recurringSchedules).toEqual([]);
  });

  it('keeps sample dates valid in short months', () => {
    const data = createSampleData(new Date(2026, 1, 1));

    expect(data.transactions.map((transaction) => transaction.date)).toEqual([
      '2026-02-25',
      '2026-02-01',
      '2026-02-05',
    ]);
  });
});
