import { describe, expect, it } from 'vitest';
import { instant, localDate } from '../domain/value-types';
import { moneyCents } from '../domain/money';
import { EventLogError, parseEventLog, serializeEventLog, TransactionPostedDraft } from './events';
import { InMemoryEventStore } from './event-store';

function posting(overrides: Partial<TransactionPostedDraft> = {}): TransactionPostedDraft {
  return {
    kind: 'transaction-posted',
    eventId: 'event-1',
    recordedAt: instant('2026-09-15T12:00:00.000Z'),
    effectiveDate: localDate('2026-09-15'),
    transactionId: 'transaction-1',
    direction: 'expense',
    amountCents: moneyCents(5_000),
    categoryId: 'groceries',
    description: 'Market',
    ...overrides,
  };
}

describe('append-only financial event store', () => {
  it('assigns stable contiguous sequence numbers and returns immutable snapshots', () => {
    const store = new InMemoryEventStore();
    const first = store.append(posting());
    const second = store.append(
      posting({
        eventId: 'event-2',
        transactionId: 'transaction-2',
        effectiveDate: localDate('2026-09-16'),
      }),
    );

    expect(first.sequence).toBe(1);
    expect(second.sequence).toBe(2);
    expect(store.readAll().map((event) => event.eventId)).toEqual(['event-1', 'event-2']);
    expect(Object.isFrozen(store.readAll()[0])).toBe(true);
  });

  it('makes retries with the same event id idempotent and rejects changed content', () => {
    const store = new InMemoryEventStore();
    const first = store.append(posting());

    expect(store.append(posting())).toEqual(first);
    expect(store.readAll()).toHaveLength(1);
    expect(() => store.append(posting({ amountCents: moneyCents(6_000) }))).toThrowError(
      EventLogError,
    );
  });

  it('round-trips canonical serialization and rejects corrupt logs', () => {
    const store = new InMemoryEventStore();
    store.append(posting());
    const serialized = serializeEventLog(store.readAll());

    expect(serializeEventLog(parseEventLog(serialized))).toBe(serialized);
    expect(() => parseEventLog('{bad json')).toThrowError(EventLogError);
    expect(() => parseEventLog('{"schemaVersion":1,"events":[{}]}')).toThrowError(EventLogError);
  });

  it('requires a valid active transaction when appending a reversal', () => {
    const store = new InMemoryEventStore();
    expect(() =>
      store.append({
        kind: 'transaction-reversed',
        eventId: 'reversal-1',
        recordedAt: instant('2026-09-16T12:00:00.000Z'),
        effectiveDate: localDate('2026-09-15'),
        transactionId: 'transaction-1',
        reversesEventId: 'missing-event',
        reason: 'Correction',
      }),
    ).toThrowError(EventLogError);
  });

  it('does not partially append a batch when any event is invalid', () => {
    const store = new InMemoryEventStore();
    expect(() =>
      store.appendMany([
        posting(),
        {
          kind: 'transaction-reversed',
          eventId: 'invalid-reversal',
          recordedAt: instant('2026-09-16T12:00:00.000Z'),
          effectiveDate: localDate('2026-09-15'),
          transactionId: 'transaction-1',
          reversesEventId: 'unknown',
          reason: 'Invalid batch member',
        },
      ]),
    ).toThrowError(EventLogError);

    expect(store.readAll()).toEqual([]);
  });
});
