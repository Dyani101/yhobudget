import { BudgetData } from '../../domain/models/budget.models';
import { createSampleData } from '../../domain/sample-data';
import {
  BudgetRepository,
  BUDGET_STORAGE_KEY,
  LocalStorageBudgetRepository,
} from '../persistence/budget.repository';
import {
  FINANCIAL_EVENT_STORAGE_KEY,
  LocalStorageEventStore,
} from '../persistence/local-storage-event-store';
import { InMemoryEventStore } from '@yhobudget/financial-engine';
import { BudgetStateService } from './budget-state.service';

const fixedClock = () => new Date('2026-12-31T12:00:00.000Z');

afterEach(() => {
  localStorage.removeItem(BUDGET_STORAGE_KEY);
  localStorage.removeItem(FINANCIAL_EVENT_STORAGE_KEY);
});

class TestBudgetRepository implements BudgetRepository {
  data: BudgetData | null = null;
  savedData: BudgetData | null = null;
  loadError: Error | null = null;
  saveError: Error | null = null;

  load(): BudgetData | null {
    if (this.loadError) {
      throw this.loadError;
    }
    return this.data;
  }

  save(data: BudgetData): void {
    if (this.saveError) {
      throw this.saveError;
    }
    this.savedData = data;
  }
}

describe('BudgetStateService', () => {
  it('seeds the app and replays its transactions through the independent engine', () => {
    const repository = new TestBudgetRepository();
    const eventStore = new InMemoryEventStore();
    const state = new BudgetStateService(repository, eventStore, fixedClock);

    state.initialize();
    const data = state.data();

    expect(data).not.toBeNull();
    expect(repository.savedData).toBe(data);
    expect(eventStore.readAll()).toHaveLength(data?.transactions.length ?? 0);
    expect(state.ledger()?.entries).toHaveLength(data?.transactions.length ?? 0);
    expect(state.error()).toBeNull();
  });

  it('loads existing data without overwriting it and imports its transactions once', () => {
    const repository = new TestBudgetRepository();
    const existing = createSampleData(new Date(2025, 5, 1));
    repository.data = existing;
    const eventStore = new InMemoryEventStore();
    const state = new BudgetStateService(repository, eventStore, fixedClock);

    state.initialize();
    state.initialize();

    expect(state.data()).toBe(existing);
    expect(repository.savedData).toBeNull();
    expect(eventStore.readAll()).toHaveLength(existing.transactions.length);
  });

  it('exposes initialization failures and does not present fallback data as loaded', () => {
    const repository = new TestBudgetRepository();
    repository.loadError = new Error('Saved data is invalid.');
    const state = new BudgetStateService(repository, new InMemoryEventStore(), fixedClock);

    state.initialize();

    expect(state.data()).toBeNull();
    expect(state.ledger()).toBeNull();
    expect(state.error()).toBe('Saved data is invalid.');
  });

  it('reports seed persistence failures instead of claiming initialization succeeded', () => {
    const repository = new TestBudgetRepository();
    repository.saveError = new Error('Storage is full.');
    const state = new BudgetStateService(repository, new InMemoryEventStore(), fixedClock);

    state.initialize();

    expect(state.data()).toBeNull();
    expect(state.ledger()).toBeNull();
    expect(state.error()).toBe('Storage is full.');
  });

  it('leaves invalid existing Local Storage data untouched during initialization', () => {
    const invalidData = createSampleData(new Date(2026, 0, 10));
    const transaction = invalidData.transactions.find((item) => item.type === 'expense');
    if (!transaction) {
      throw new Error('Expected synthetic expense transaction.');
    }
    transaction.recurringOccurrence = {
      scheduleId: 'schedule-that-does-not-exist',
      scheduledDate: transaction.date,
    };
    const raw = JSON.stringify({ schemaVersion: 1, data: invalidData });
    localStorage.setItem(BUDGET_STORAGE_KEY, raw);

    const state = new BudgetStateService(
      new LocalStorageBudgetRepository(localStorage),
      new LocalStorageEventStore(localStorage),
      fixedClock,
    );
    state.initialize();

    expect(state.data()).toBeNull();
    expect(state.error()).toContain('invalid');
    expect(localStorage.getItem(BUDGET_STORAGE_KEY)).toBe(raw);
    expect(localStorage.getItem(FINANCIAL_EVENT_STORAGE_KEY)).toBeNull();
  });
});
