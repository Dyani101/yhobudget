export type EntityId = string;
export type MoneyCents = number;
export type MonthKey = `${number}-${string}`;
export type LocalDate = `${number}-${string}-${string}`;

export interface Category {
  id: EntityId;
  name: string;
  kind: 'income' | 'expense' | 'both';
  archived: boolean;
}

export interface BudgetAllocation {
  categoryId: EntityId;
  amountCents: MoneyCents;
}

export interface MonthlyBudget {
  month: MonthKey;
  plannedIncomeCents: MoneyCents;
  allocations: BudgetAllocation[];
}

export interface RecurringOccurrence {
  scheduleId: EntityId;
  scheduledDate: LocalDate;
}

export interface Transaction {
  id: EntityId;
  type: 'income' | 'expense';
  description: string;
  amountCents: MoneyCents;
  date: LocalDate;
  categoryId: EntityId;
  recurringOccurrence?: RecurringOccurrence;
}

export interface RecurringSchedule {
  id: EntityId;
  description: string;
  amountCents: MoneyCents;
  categoryId: EntityId;
  frequency: 'weekly' | 'monthly';
  interval: number;
  startDate: LocalDate;
  nextPaymentDate: LocalDate;
  status: 'active' | 'paused' | 'cancelled';
}

export interface BudgetData {
  categories: Category[];
  budgets: MonthlyBudget[];
  transactions: Transaction[];
  recurringSchedules: RecurringSchedule[];
}

export interface StoredBudgetDataV1 {
  schemaVersion: 1;
  data: BudgetData;
}
