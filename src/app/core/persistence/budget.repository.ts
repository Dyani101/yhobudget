import { Inject, inject, Injectable, InjectionToken } from '@angular/core';
import { BudgetData } from '../../domain/models/budget.models';
import { decodeStoredData, encodeStoredData } from './storage-codec';

export const BUDGET_STORAGE_KEY = 'yhobudget.data';

export class BudgetRepositoryError extends Error {
  constructor(
    readonly operation: 'read' | 'write',
    options?: ErrorOptions,
  ) {
    super(
      operation === 'read'
        ? 'Browser storage could not be read. Check your browser privacy and storage settings.'
        : 'Budget data could not be saved. Check available browser storage space.',
      options,
    );
    this.name = 'BudgetRepositoryError';
  }
}

export interface BudgetRepository {
  load(): BudgetData | null;
  save(data: BudgetData): void;
}

export const BUDGET_STORAGE = new InjectionToken<Storage>('BUDGET_STORAGE', {
  providedIn: 'root',
  factory: () => window.localStorage,
});

@Injectable({ providedIn: 'root' })
export class LocalStorageBudgetRepository implements BudgetRepository {
  constructor(@Inject(BUDGET_STORAGE) private readonly storage: Storage) {}

  load(): BudgetData | null {
    let raw: string | null;
    try {
      raw = this.storage.getItem(BUDGET_STORAGE_KEY);
    } catch (error: unknown) {
      throw new BudgetRepositoryError('read', { cause: error });
    }

    return raw === null ? null : decodeStoredData(raw);
  }

  save(data: BudgetData): void {
    const serialized = encodeStoredData(data);
    try {
      this.storage.setItem(BUDGET_STORAGE_KEY, serialized);
    } catch (error: unknown) {
      throw new BudgetRepositoryError('write', { cause: error });
    }
  }
}

export const BUDGET_REPOSITORY = new InjectionToken<BudgetRepository>('BUDGET_REPOSITORY', {
  providedIn: 'root',
  factory: () => inject(LocalStorageBudgetRepository),
});
