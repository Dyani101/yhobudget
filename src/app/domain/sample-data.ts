import {
  BudgetData,
  LocalDate,
  MonthKey,
} from './models/budget.models';

function toLocalDate(year: number, month: number, day: number): LocalDate {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function dateInMonth(year: number, month: number, day: number): LocalDate {
  const lastDay = new Date(year, month, 0).getDate();
  return toLocalDate(year, month, Math.min(day, lastDay));
}

export function createSampleData(today = new Date()): BudgetData {
  const year = today.getFullYear();
  const monthNumber = today.getMonth() + 1;
  const month = `${year}-${String(monthNumber).padStart(2, '0')}` as MonthKey;

  const categories = [
    { id: 'salary', name: 'Salary', kind: 'income' as const, archived: false },
    { id: 'housing', name: 'Housing', kind: 'expense' as const, archived: false },
    { id: 'groceries', name: 'Groceries', kind: 'expense' as const, archived: false },
    { id: 'transport', name: 'Transport', kind: 'expense' as const, archived: false },
    { id: 'utilities', name: 'Utilities', kind: 'expense' as const, archived: false },
  ];

  return {
    categories,
    budgets: [
      {
        month,
        plannedIncomeCents: 3_500_000,
        allocations: [
          { categoryId: 'housing', amountCents: 950_000 },
          { categoryId: 'groceries', amountCents: 450_000 },
          { categoryId: 'transport', amountCents: 300_000 },
          { categoryId: 'utilities', amountCents: 250_000 },
        ],
      },
    ],
    transactions: [
      {
        id: 'sample-salary',
        type: 'income',
        description: 'Monthly salary',
        amountCents: 3_500_000,
        date: dateInMonth(year, monthNumber, 25),
        categoryId: 'salary',
      },
      {
        id: 'sample-rent',
        type: 'expense',
        description: 'Monthly rent',
        amountCents: 950_000,
        date: dateInMonth(year, monthNumber, 1),
        categoryId: 'housing',
      },
      {
        id: 'sample-groceries',
        type: 'expense',
        description: 'Weekly groceries',
        amountCents: 125_500,
        date: dateInMonth(year, monthNumber, 5),
        categoryId: 'groceries',
      },
    ],
    recurringSchedules: [],
  };
}
