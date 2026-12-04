import {
  EventLogError,
  instant,
  localDate,
  moneyCents,
  TransactionPostedDraft,
} from '@yhobudget/financial-engine';
import {
  FINANCIAL_EVENT_STORAGE_KEY,
  FinancialEventPersistenceError,
  LocalStorageEventStore,
} from './local-storage-event-store';

class TestStorage implements Storage {
  readonly values = new Map<string, string>();
  failureMode: 'none' | 'before-write' | 'after-write' = 'none';

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.failureMode === 'before-write') {
      throw new Error('Storage write interrupted.');
    }
    this.values.set(key, String(value));
    if (this.failureMode === 'after-write') {
      this.failureMode = 'none';
      throw new Error('Write acknowledgement interrupted.');
    }
  }
}

function posting(eventId: string): TransactionPostedDraft {
  return {
    kind: 'transaction-posted',
    eventId,
    recordedAt: instant('2026-09-15T12:00:00.000Z'),
    effectiveDate: localDate('2026-09-15'),
    transactionId: eventId,
    direction: 'expense',
    amountCents: moneyCents(5_000),
    categoryId: 'groceries',
    description: 'Market',
  };
}

function reversal(eventId: string): {
  kind: 'transaction-reversed';
  eventId: string;
  recordedAt: ReturnType<typeof instant>;
  effectiveDate: ReturnType<typeof localDate>;
  transactionId: string;
  reversesEventId: string;
  reason: string;
} {
  return {
    kind: 'transaction-reversed',
    eventId,
    recordedAt: instant('2026-09-16T12:00:00.000Z'),
    effectiveDate: localDate('2026-09-15'),
    transactionId: 'rent',
    reversesEventId: 'rent-original',
    reason: 'Corrected value',
  };
}

describe('LocalStorageEventStore', () => {
  it('preserves the committed log after a failed write and allows a safe retry', () => {
    const storage = new TestStorage();
    const store = new LocalStorageEventStore(storage);
    store.append(posting('first'));
    const committedLog = storage.getItem(FINANCIAL_EVENT_STORAGE_KEY);

    storage.failureMode = 'before-write';
    expect(() => store.append(posting('second'))).toThrowError(FinancialEventPersistenceError);
    expect(storage.getItem(FINANCIAL_EVENT_STORAGE_KEY)).toBe(committedLog);
    expect(store.readAll().map((event) => event.eventId)).toEqual(['first']);

    storage.failureMode = 'none';
    store.append(posting('second'));
    expect(store.readAll().map((event) => event.eventId)).toEqual(['first', 'second']);
  });

  it('recovers an ambiguous committed write by making a retry idempotent', () => {
    const storage = new TestStorage();
    const store = new LocalStorageEventStore(storage);
    storage.failureMode = 'after-write';

    expect(() => store.append(posting('committed-on-interruption'))).toThrowError(
      FinancialEventPersistenceError,
    );

    const recovered = store.append(posting('committed-on-interruption'));
    expect(recovered.sequence).toBe(1);
    expect(store.readAll()).toHaveLength(1);
  });

  it('stores correction events as one recoverable append batch', () => {
    const storage = new TestStorage();
    const store = new LocalStorageEventStore(storage);
    const original = posting('rent-original');
    original.transactionId = 'rent';
    store.append(original);

    const reversalEvent = reversal('rent-reversal');
    const replacement = posting('rent-corrected');
    replacement.transactionId = 'rent';
    replacement.recordedAt = instant('2026-09-16T12:00:00.000Z');
    replacement.amountCents = moneyCents(6_000);
    const correction = [reversalEvent, replacement] as const;
    storage.failureMode = 'after-write';

    expect(() => store.appendMany(correction)).toThrowError(FinancialEventPersistenceError);
    expect(store.readAll().map((event) => event.kind)).toEqual([
      'transaction-posted',
      'transaction-reversed',
      'transaction-posted',
    ]);

    store.appendMany(correction);
    expect(store.readAll()).toHaveLength(3);
  });

  it('fails closed on corrupted persisted events without overwriting them', () => {
    const storage = new TestStorage();
    const store = new LocalStorageEventStore(storage);
    storage.setItem(FINANCIAL_EVENT_STORAGE_KEY, '{"schemaVersion":1,"events":[{}]}');
    const original = storage.getItem(FINANCIAL_EVENT_STORAGE_KEY);

    expect(() => store.readAll()).toThrowError(EventLogError);
    expect(() => store.append(posting('new-event'))).toThrowError(EventLogError);
    expect(storage.getItem(FINANCIAL_EVENT_STORAGE_KEY)).toBe(original);
  });
});
