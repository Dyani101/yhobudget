import { Inject, Injectable, signal } from '@angular/core';
import { BUDGET_REPOSITORY, BudgetRepository } from '../persistence/budget.repository';
import { createSampleData } from '../../domain/sample-data';
import { BudgetData } from '../../domain/models/budget.models';

@Injectable({ providedIn: 'root' })
export class BudgetStateService {
  readonly data = signal<BudgetData | null>(null);
  readonly error = signal<string | null>(null);

  constructor(@Inject(BUDGET_REPOSITORY) private readonly repository: BudgetRepository) {}

  initialize(): void {
    try {
      const savedData = this.repository.load();
      if (savedData) {
        this.data.set(savedData);
        return;
      }

      const sampleData = createSampleData();
      this.repository.save(sampleData);
      this.data.set(sampleData);
    } catch (error: unknown) {
      this.error.set(
        error instanceof Error
          ? error.message
          : 'An unexpected error prevented budget data from loading.',
      );
    }
  }
}
