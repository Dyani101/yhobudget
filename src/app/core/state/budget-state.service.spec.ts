import { BudgetData } from '../../domain/models/budget.models';
import { createSampleData } from '../../domain/sample-data';
import { BudgetRepository } from '../persistence/budget.repository';
import { BudgetStateService } from './budget-state.service';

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
  it('seeds and persists synthetic data only when storage is empty', () => {
    const repository = new TestBudgetRepository();
    const state = new BudgetStateService(repository);

    state.initialize();

    expect(state.data()).not.toBeNull();
    expect(repository.savedData).toBe(state.data());
    expect(state.error()).toBeNull();
  });

  it('loads existing data without overwriting it', () => {
    const repository = new TestBudgetRepository();
    const existing = createSampleData(new Date(2025, 5, 1));
    repository.data = existing;
    const state = new BudgetStateService(repository);

    state.initialize();

    expect(state.data()).toBe(existing);
    expect(repository.savedData).toBeNull();
  });

  it('exposes initialization failures and does not present fallback data as loaded', () => {
    const repository = new TestBudgetRepository();
    repository.loadError = new Error('Saved data is invalid.');
    const state = new BudgetStateService(repository);

    state.initialize();

    expect(state.data()).toBeNull();
    expect(state.error()).toBe('Saved data is invalid.');
  });

  it('reports seed persistence failures instead of claiming initialization succeeded', () => {
    const repository = new TestBudgetRepository();
    repository.saveError = new Error('Storage is full.');
    const state = new BudgetStateService(repository);

    state.initialize();

    expect(state.data()).toBeNull();
    expect(state.error()).toBe('Storage is full.');
  });
});
