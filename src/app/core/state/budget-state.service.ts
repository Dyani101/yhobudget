import { Inject, Injectable, InjectionToken, signal } from '@angular/core';
import { BUDGET_REPOSITORY, BudgetRepository } from '../persistence/budget.repository';
import { FINANCIAL_EVENT_STORE } from '../persistence/local-storage-event-store';
import { createSampleData } from '../../domain/sample-data';
import { BudgetData } from '../../domain/models/budget.models';
import {
  FinancialEventStore,
  instantFromDate,
  LedgerProjection,
  localDate,
  localDateFromDate,
  moneyCents,
  replayLedger,
} from '@yhobudget/financial-engine';

export const BUDGET_CLOCK = new InjectionToken<() => Date>('BUDGET_CLOCK', {
  providedIn: 'root',
  factory: () => () => new Date(),
});

@Injectable({ providedIn: 'root' })
export class BudgetStateService {
  readonly data = signal<BudgetData | null>(null);
  readonly ledger = signal<LedgerProjection | null>(null);
  readonly error = signal<string | null>(null);

  constructor(
    @Inject(BUDGET_REPOSITORY) private readonly repository: BudgetRepository,
    @Inject(FINANCIAL_EVENT_STORE) private readonly eventStore: FinancialEventStore,
    @Inject(BUDGET_CLOCK) private readonly clock: () => Date,
  ) {}

  initialize(): void {
    try {
      const now = this.clock();
      const savedData = this.repository.load();
      let data = savedData;
      if (data === null) {
        data = createSampleData(now);
        this.repository.save(data);
      }

      this.importLegacyTransactions(data, instantFromDate(now));
      const ledger = replayLedger(this.eventStore.readAll(), {
        validAt: localDateFromDate(now),
        knownAt: instantFromDate(now),
      });

      this.data.set(data);
      this.ledger.set(ledger);
      this.error.set(null);
    } catch (error: unknown) {
      this.error.set(
        error instanceof Error
          ? error.message
          : 'An unexpected error prevented budget data from loading.',
      );
    }
  }

  private importLegacyTransactions(
    data: BudgetData,
    recordedAt: ReturnType<typeof instantFromDate>,
  ): void {
    const eventIds = new Set(this.eventStore.readAll().map((event) => event.eventId));
    const transactions = [...data.transactions].sort((left, right) => {
      if (left.date !== right.date) {
        return left.date < right.date ? -1 : 1;
      }
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });

    for (const transaction of transactions) {
      const eventId = `legacy-import:${transaction.id}`;
      if (eventIds.has(eventId)) {
        continue;
      }
      this.eventStore.append({
        kind: 'transaction-posted',
        eventId,
        recordedAt,
        effectiveDate: localDate(transaction.date),
        transactionId: transaction.id,
        direction: transaction.type,
        amountCents: moneyCents(transaction.amountCents),
        categoryId: transaction.categoryId,
        description: transaction.description,
      });
      eventIds.add(eventId);
    }
  }
}
