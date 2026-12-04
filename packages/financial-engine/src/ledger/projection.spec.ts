import { describe, expect, it } from 'vitest';
import { moneyCents } from '../domain/money';
import { instant, localDate } from '../domain/value-types';
import { InMemoryEventStore } from './event-store';
import { TransactionPostedDraft } from './events';
import { diffLedgerProjections, IncrementalLedgerProjection, replayLedger } from './projection';

function posting(eventId: string, amountCents: number, recordedAt: string): TransactionPostedDraft {
  return {
    kind: 'transaction-posted',
    eventId,
    recordedAt: instant(recordedAt),
    effectiveDate: localDate('2026-09-15'),
    transactionId: 'rent',
    direction: 'expense',
    amountCents: moneyCents(amountCents),
    categoryId: 'housing',
    description: 'Rent',
  };
}

describe('deterministic bitemporal ledger replay', () => {
  it('replays identical logs to byte-identical projections', () => {
    const store = new InMemoryEventStore();
    store.append(posting('rent-posted', 80_000, '2026-09-15T12:00:00.000Z'));
    const query = {
      validAt: localDate('2026-09-30'),
      knownAt: instant('2026-10-03T00:00:00.000Z'),
    };

    const first = replayLedger(store.readAll(), query);
    const second = replayLedger(store.readAll(), query);

    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(first.expenseCents).toBe(moneyCents(80_000));
  });

  it('separates September as known then from September as understood now', () => {
    const store = new InMemoryEventStore();
    store.append(posting('rent-original', 80_000, '2026-09-15T12:00:00.000Z'));
    const knownAtSeptemberEnd = {
      validAt: localDate('2026-09-30'),
      knownAt: instant('2026-09-30T23:59:59.999Z'),
    };

    store.append({
      kind: 'transaction-reversed',
      eventId: 'rent-correction-reversal',
      recordedAt: instant('2026-10-02T09:00:00.000Z'),
      effectiveDate: localDate('2026-09-15'),
      transactionId: 'rent',
      reversesEventId: 'rent-original',
      reason: 'Corrected rent amount',
    });
    store.append(posting('rent-corrected', 85_000, '2026-10-02T09:00:00.000Z'));

    const previouslyKnown = replayLedger(store.readAll(), knownAtSeptemberEnd);
    const understoodNow = replayLedger(store.readAll(), {
      validAt: localDate('2026-09-30'),
      knownAt: instant('2026-10-03T00:00:00.000Z'),
    });

    expect(previouslyKnown.expenseCents).toBe(moneyCents(80_000));
    expect(understoodNow.expenseCents).toBe(moneyCents(85_000));
    expect(understoodNow.netCents - previouslyKnown.netCents).toBe(-5_000);
    expect(diffLedgerProjections(previouslyKnown, understoodNow)).toMatchObject({
      incomeDeltaCents: moneyCents(0),
      expenseDeltaCents: moneyCents(5_000),
      netDeltaCents: moneyCents(-5_000),
      changes: [
        {
          transactionId: 'rent',
          before: { eventId: 'rent-original', amountCents: moneyCents(80_000) },
          after: { eventId: 'rent-corrected', amountCents: moneyCents(85_000) },
        },
      ],
    });
    expect(store.readAll()).toHaveLength(3);
  });

  it('matches an incrementally maintained projection to a full replay', () => {
    const store = new InMemoryEventStore();
    store.append(posting('rent-original', 80_000, '2026-09-15T12:00:00.000Z'));
    store.append({
      kind: 'transaction-reversed',
      eventId: 'rent-reversal',
      recordedAt: instant('2026-10-02T09:00:00.000Z'),
      effectiveDate: localDate('2026-09-15'),
      transactionId: 'rent',
      reversesEventId: 'rent-original',
      reason: 'Correction',
    });
    store.append(posting('rent-corrected', 85_000, '2026-10-02T09:00:00.000Z'));

    const incremental = new IncrementalLedgerProjection();
    for (const event of store.readAll()) {
      incremental.append(event);
    }

    expect(incremental.snapshot()).toEqual(
      replayLedger(store.readAll(), {
        validAt: localDate('9999-12-31'),
        knownAt: instant('9999-12-31T23:59:59.999Z'),
      }),
    );
  });
});
