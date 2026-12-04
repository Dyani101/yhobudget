import { createSampleData } from '../../domain/sample-data';
import { BudgetRepositoryError, BUDGET_STORAGE_KEY, LocalStorageBudgetRepository } from './budget.repository';
import { StoredDataError } from './storage-codec';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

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
    this.values.set(key, String(value));
  }
}

describe('LocalStorageBudgetRepository', () => {
  it('returns null when no budget has been saved and round-trips saved data', () => {
    const storage = new MemoryStorage();
    const repository = new LocalStorageBudgetRepository(storage);
    const data = createSampleData(new Date(2026, 0, 10));

    expect(repository.load()).toBeNull();
    repository.save(data);

    expect(storage.getItem(BUDGET_STORAGE_KEY)).not.toBeNull();
    expect(repository.load()).toEqual(data);
  });

  it('surfaces corrupt data without replacing it', () => {
    const storage = new MemoryStorage();
    const repository = new LocalStorageBudgetRepository(storage);
    storage.setItem(BUDGET_STORAGE_KEY, '{broken');

    expect(() => repository.load()).toThrowError(StoredDataError);
    expect(storage.getItem(BUDGET_STORAGE_KEY)).toBe('{broken');
  });

  it('reports browser storage write failures', () => {
    const storage = new MemoryStorage();
    storage.setItem = () => {
      throw new Error('quota exceeded');
    };
    const repository = new LocalStorageBudgetRepository(storage);

    expect(() => repository.save(createSampleData())).toThrowError(
      expect.objectContaining<Partial<BudgetRepositoryError>>({ operation: 'write' }),
    );
  });
});
