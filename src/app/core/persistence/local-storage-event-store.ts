import { Inject, inject, Injectable, InjectionToken } from '@angular/core';
import {
  EventLogError,
  FinancialEvent,
  FinancialEventDraft,
  FinancialEventStore,
  InMemoryEventStore,
  parseEventLog,
  serializeEventLog,
} from '@yhobudget/financial-engine';
import { BUDGET_STORAGE } from './budget.repository';

export const FINANCIAL_EVENT_STORAGE_KEY = 'yhobudget.financial-events.v1';

export class FinancialEventPersistenceError extends Error {
  constructor(
    readonly operation: 'read' | 'write',
    options?: ErrorOptions,
  ) {
    super(
      operation === 'read'
        ? 'The financial event log could not be read from browser storage.'
        : 'The financial event log could not be saved to browser storage.',
      options,
    );
    this.name = 'FinancialEventPersistenceError';
  }
}

@Injectable({ providedIn: 'root' })
export class LocalStorageEventStore implements FinancialEventStore {
  constructor(@Inject(BUDGET_STORAGE) private readonly storage: Storage) {}

  readAll(): readonly FinancialEvent[] {
    let raw: string | null;
    try {
      raw = this.storage.getItem(FINANCIAL_EVENT_STORAGE_KEY);
    } catch (error: unknown) {
      throw new FinancialEventPersistenceError('read', { cause: error });
    }

    return raw === null ? [] : parseEventLog(raw);
  }

  append(draft: FinancialEventDraft): FinancialEvent {
    const [event] = this.appendMany([draft]);
    if (!event) {
      throw new EventLogError('Appending an event produced no result.', 'invalid-event');
    }
    return event;
  }

  appendMany(drafts: readonly FinancialEventDraft[]): FinancialEvent[] {
    if (drafts.length === 0) {
      return [];
    }
    const existing = this.readAll();
    const store = new InMemoryEventStore(existing);
    const appended = store.appendMany(drafts);
    if (!appended.some((event) => event.sequence > existing.length)) {
      return appended;
    }

    const serialized = serializeEventLog(store.readAll());
    try {
      this.storage.setItem(FINANCIAL_EVENT_STORAGE_KEY, serialized);
    } catch (error: unknown) {
      throw new FinancialEventPersistenceError('write', { cause: error });
    }
    return appended;
  }
}

export const FINANCIAL_EVENT_STORE = new InjectionToken<FinancialEventStore>(
  'FINANCIAL_EVENT_STORE',
  {
    providedIn: 'root',
    factory: () => inject(LocalStorageEventStore),
  },
);
