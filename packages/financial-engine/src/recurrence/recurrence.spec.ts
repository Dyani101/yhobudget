import { describe, expect, it } from 'vitest';
import { moneyCents } from '../domain/money';
import { localDate } from '../domain/value-types';
import { evaluateRecurrence, RecurrenceSchedule } from './recurrence';

function schedule(overrides: Partial<RecurrenceSchedule> = {}): RecurrenceSchedule {
  return {
    scheduleId: 'rent',
    frequency: 'monthly',
    interval: 1,
    startDate: localDate('2026-01-31'),
    amountCents: moneyCents(100_000),
    amountChanges: [],
    skippedDates: [],
    categoryId: 'housing',
    ...overrides,
  };
}

describe('typed recurrence evaluation', () => {
  it('keeps monthly occurrences anchored at the original month day', () => {
    const occurrences = evaluateRecurrence(schedule(), localDate('2026-04-30'));

    expect(occurrences.map((item) => item.dueDate)).toEqual([
      localDate('2026-01-31'),
      localDate('2026-02-28'),
      localDate('2026-03-31'),
      localDate('2026-04-30'),
    ]);
  });

  it('evaluates weekly skips, inclusive end dates and effective amount changes', () => {
    const occurrences = evaluateRecurrence(
      schedule({
        frequency: 'weekly',
        interval: 2,
        startDate: localDate('2026-06-05'),
        endDate: localDate('2026-07-03'),
        skippedDates: [localDate('2026-06-19')],
        amountChanges: [
          { effectiveFrom: localDate('2026-06-20'), amountCents: moneyCents(120_000) },
        ],
      }),
      localDate('2026-07-10'),
    );

    expect(occurrences).toEqual([
      {
        scheduleId: 'rent',
        dueDate: localDate('2026-06-05'),
        amountCents: moneyCents(100_000),
        categoryId: 'housing',
      },
      {
        scheduleId: 'rent',
        dueDate: localDate('2026-07-03'),
        amountCents: moneyCents(120_000),
        categoryId: 'housing',
      },
    ]);
  });

  it('clamps annual leap-day schedules without drifting their anchor', () => {
    const occurrences = evaluateRecurrence(
      schedule({
        frequency: 'annual',
        startDate: localDate('2024-02-29'),
      }),
      localDate('2028-02-29'),
    );

    expect(occurrences.map((item) => item.dueDate)).toEqual([
      localDate('2024-02-29'),
      localDate('2025-02-28'),
      localDate('2026-02-28'),
      localDate('2027-02-28'),
      localDate('2028-02-29'),
    ]);
  });

  it('rejects duplicate amount change dates and yields no occurrences before start', () => {
    expect(() =>
      evaluateRecurrence(
        schedule({
          amountChanges: [
            { effectiveFrom: localDate('2026-02-01'), amountCents: moneyCents(120_000) },
            { effectiveFrom: localDate('2026-02-01'), amountCents: moneyCents(130_000) },
          ],
        }),
        localDate('2026-04-01'),
      ),
    ).toThrow();
    expect(evaluateRecurrence(schedule(), localDate('2025-12-31'))).toEqual([]);
  });
});
