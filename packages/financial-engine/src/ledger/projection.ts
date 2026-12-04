import { addCents, MoneyCents, moneyCents, subtractCents } from '../domain/money';
import {
  instant,
  Instant,
  isInstant,
  isLocalDate,
  localDate,
  LocalDate,
} from '../domain/value-types';
import { FinancialEvent, TransactionPosted, validateEventLog } from './events';

export interface LedgerQuery {
  validAt: LocalDate;
  knownAt: Instant;
}

export interface LedgerEntry {
  eventId: string;
  transactionId: string;
  effectiveDate: LocalDate;
  sequence: number;
  direction: 'income' | 'expense';
  amountCents: MoneyCents;
  categoryId: string;
  description: string;
}

export interface CategoryPosition {
  categoryId: string;
  incomeCents: MoneyCents;
  expenseCents: MoneyCents;
}

export interface LedgerProjection {
  query: LedgerQuery;
  entries: LedgerEntry[];
  incomeCents: MoneyCents;
  expenseCents: MoneyCents;
  netCents: MoneyCents;
  byCategory: CategoryPosition[];
}

export interface ProjectionChange {
  transactionId: string;
  before: LedgerEntry | null;
  after: LedgerEntry | null;
}

export interface LedgerProjectionDiff {
  incomeDeltaCents: MoneyCents;
  expenseDeltaCents: MoneyCents;
  netDeltaCents: MoneyCents;
  changes: ProjectionChange[];
}

function compareEntries(left: LedgerEntry, right: LedgerEntry): number {
  if (left.effectiveDate !== right.effectiveDate) {
    return left.effectiveDate < right.effectiveDate ? -1 : 1;
  }
  return left.sequence - right.sequence;
}

function compareStrings(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function entryFromEvent(event: TransactionPosted): LedgerEntry {
  return {
    eventId: event.eventId,
    transactionId: event.transactionId,
    effectiveDate: event.effectiveDate,
    sequence: event.sequence,
    direction: event.direction,
    amountCents: event.amountCents,
    categoryId: event.categoryId,
    description: event.description,
  };
}

function projectEntries(entries: LedgerEntry[], query: LedgerQuery): LedgerProjection {
  entries.sort(compareEntries);
  let incomeCents = moneyCents(0);
  let expenseCents = moneyCents(0);
  const categories = new Map<string, CategoryPosition>();

  for (const entry of entries) {
    const position = categories.get(entry.categoryId) ?? {
      categoryId: entry.categoryId,
      incomeCents: moneyCents(0),
      expenseCents: moneyCents(0),
    };
    if (entry.direction === 'income') {
      incomeCents = addCents(incomeCents, entry.amountCents);
      position.incomeCents = addCents(position.incomeCents, entry.amountCents);
    } else {
      expenseCents = addCents(expenseCents, entry.amountCents);
      position.expenseCents = addCents(position.expenseCents, entry.amountCents);
    }
    categories.set(entry.categoryId, position);
  }

  return {
    query: { validAt: query.validAt, knownAt: query.knownAt },
    entries,
    incomeCents,
    expenseCents,
    netCents: subtractCents(incomeCents, expenseCents),
    byCategory: [...categories.values()].sort((left, right) =>
      compareStrings(left.categoryId, right.categoryId),
    ),
  };
}

export function replayLedger(
  eventLog: readonly FinancialEvent[],
  query: LedgerQuery,
): LedgerProjection {
  if (!isLocalDate(query.validAt) || !isInstant(query.knownAt)) {
    throw new RangeError('Ledger query requires a valid date and UTC transaction-time instant.');
  }
  validateEventLog(eventLog);

  const visibleEvents = eventLog.filter(
    (event) => event.recordedAt <= query.knownAt && event.effectiveDate <= query.validAt,
  );
  const reversedEventIds = new Set(
    visibleEvents
      .filter((event) => event.kind === 'transaction-reversed')
      .map((event) => event.reversesEventId),
  );
  const entries = visibleEvents
    .filter(
      (event): event is TransactionPosted =>
        event.kind === 'transaction-posted' && !reversedEventIds.has(event.eventId),
    )
    .map(entryFromEvent);

  return projectEntries(entries, query);
}

export function diffLedgerProjections(
  before: LedgerProjection,
  after: LedgerProjection,
): LedgerProjectionDiff {
  const beforeByTransaction = new Map(before.entries.map((entry) => [entry.transactionId, entry]));
  const afterByTransaction = new Map(after.entries.map((entry) => [entry.transactionId, entry]));
  const transactionIds = [
    ...new Set([...beforeByTransaction.keys(), ...afterByTransaction.keys()]),
  ].sort(compareStrings);
  const changes = transactionIds.flatMap((transactionId) => {
    const previous = beforeByTransaction.get(transactionId) ?? null;
    const current = afterByTransaction.get(transactionId) ?? null;
    if (JSON.stringify(previous) === JSON.stringify(current)) {
      return [];
    }
    return [{ transactionId, before: previous, after: current }];
  });

  return {
    incomeDeltaCents: subtractCents(after.incomeCents, before.incomeCents),
    expenseDeltaCents: subtractCents(after.expenseCents, before.expenseCents),
    netDeltaCents: subtractCents(after.netCents, before.netCents),
    changes,
  };
}

export class IncrementalLedgerProjection {
  private readonly eventLog: FinancialEvent[] = [];
  private readonly activePostings = new Map<string, TransactionPosted>();

  append(event: FinancialEvent): void {
    const immutableEvent = Object.freeze({ ...event });
    validateEventLog([...this.eventLog, immutableEvent]);
    if (immutableEvent.kind === 'transaction-posted') {
      this.activePostings.set(immutableEvent.eventId, immutableEvent);
    } else {
      this.activePostings.delete(immutableEvent.reversesEventId);
    }
    this.eventLog.push(immutableEvent);
  }

  snapshot(): LedgerProjection {
    const query: LedgerQuery = {
      validAt: localDate('9999-12-31'),
      knownAt: instant('9999-12-31T23:59:59.999Z'),
    };
    return projectEntries([...this.activePostings.values()].map(entryFromEvent), query);
  }
}
