import { Instant, isInstant, isLocalDate, LocalDate } from '../domain/value-types';
import { isMoneyCents, MoneyCents } from '../domain/money';

export interface TransactionPostedDraft {
  kind: 'transaction-posted';
  eventId: string;
  recordedAt: Instant;
  effectiveDate: LocalDate;
  transactionId: string;
  direction: 'income' | 'expense';
  amountCents: MoneyCents;
  categoryId: string;
  description: string;
}

export interface TransactionReversedDraft {
  kind: 'transaction-reversed';
  eventId: string;
  recordedAt: Instant;
  effectiveDate: LocalDate;
  transactionId: string;
  reversesEventId: string;
  reason: string;
}

export type FinancialEventDraft = TransactionPostedDraft | TransactionReversedDraft;

export interface TransactionPosted extends TransactionPostedDraft {
  sequence: number;
}

export interface TransactionReversed extends TransactionReversedDraft {
  sequence: number;
}

export type FinancialEvent = TransactionPosted | TransactionReversed;

export class EventLogError extends Error {
  constructor(
    message: string,
    readonly reason:
      | 'invalid-json'
      | 'unsupported-version'
      | 'invalid-event'
      | 'invalid-order'
      | 'duplicate-id'
      | 'invalid-reversal',
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'EventLogError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function normalizeEvent(value: unknown): FinancialEvent {
  if (
    !isRecord(value) ||
    !nonEmptyString(value['eventId']) ||
    !isInstant(value['recordedAt']) ||
    !isLocalDate(value['effectiveDate']) ||
    !Number.isSafeInteger(value['sequence']) ||
    Number(value['sequence']) < 1
  ) {
    throw new EventLogError('Event metadata is invalid.', 'invalid-event');
  }

  const base = {
    eventId: value['eventId'],
    recordedAt: value['recordedAt'],
    sequence: Number(value['sequence']),
    effectiveDate: value['effectiveDate'],
  };

  if (value['kind'] === 'transaction-posted') {
    if (
      !nonEmptyString(value['transactionId']) ||
      (value['direction'] !== 'income' && value['direction'] !== 'expense') ||
      !isMoneyCents(value['amountCents']) ||
      Number(value['amountCents']) <= 0 ||
      !nonEmptyString(value['categoryId']) ||
      !nonEmptyString(value['description'])
    ) {
      throw new EventLogError('Posted transaction fields are invalid.', 'invalid-event');
    }
    return {
      kind: 'transaction-posted',
      ...base,
      transactionId: value['transactionId'],
      direction: value['direction'],
      amountCents: value['amountCents'],
      categoryId: value['categoryId'],
      description: value['description'],
    };
  }

  if (
    value['kind'] === 'transaction-reversed' &&
    nonEmptyString(value['transactionId']) &&
    nonEmptyString(value['reversesEventId']) &&
    nonEmptyString(value['reason'])
  ) {
    return {
      kind: 'transaction-reversed',
      ...base,
      transactionId: value['transactionId'],
      reversesEventId: value['reversesEventId'],
      reason: value['reason'],
    };
  }

  throw new EventLogError('Event kind or fields are invalid.', 'invalid-event');
}

function canonicalEvent(event: FinancialEvent): FinancialEvent {
  if (event.kind === 'transaction-posted') {
    return {
      kind: 'transaction-posted',
      eventId: event.eventId,
      recordedAt: event.recordedAt,
      sequence: event.sequence,
      effectiveDate: event.effectiveDate,
      transactionId: event.transactionId,
      direction: event.direction,
      amountCents: event.amountCents,
      categoryId: event.categoryId,
      description: event.description,
    };
  }
  return {
    kind: 'transaction-reversed',
    eventId: event.eventId,
    recordedAt: event.recordedAt,
    sequence: event.sequence,
    effectiveDate: event.effectiveDate,
    transactionId: event.transactionId,
    reversesEventId: event.reversesEventId,
    reason: event.reason,
  };
}

export function validateEventLog(events: readonly FinancialEvent[]): void {
  const eventIds = new Set<string>();
  const activeTransactions = new Map<string, TransactionPosted>();
  const postsByEventId = new Map<string, TransactionPosted>();

  for (let index = 0; index < events.length; index += 1) {
    const untrustedEvent = events[index];
    if (!untrustedEvent) {
      throw new EventLogError('Event log cannot contain missing entries.', 'invalid-event');
    }
    const event = normalizeEvent(untrustedEvent);
    if (event.sequence !== index + 1) {
      throw new EventLogError('Event sequence must be contiguous and ordered.', 'invalid-order');
    }
    if (eventIds.has(event.eventId)) {
      throw new EventLogError('Event identifiers must be unique.', 'duplicate-id');
    }
    eventIds.add(event.eventId);

    if (event.kind === 'transaction-posted') {
      if (activeTransactions.has(event.transactionId)) {
        throw new EventLogError(
          'A transaction cannot have more than one active posting.',
          'invalid-event',
        );
      }
      activeTransactions.set(event.transactionId, event);
      postsByEventId.set(event.eventId, event);
      continue;
    }

    const original = postsByEventId.get(event.reversesEventId);
    if (
      !original ||
      activeTransactions.get(event.transactionId)?.eventId !== original.eventId ||
      original.transactionId !== event.transactionId ||
      original.effectiveDate !== event.effectiveDate ||
      event.recordedAt < original.recordedAt
    ) {
      throw new EventLogError(
        'A reversal must reference the active posting for the same transaction and valid date.',
        'invalid-reversal',
      );
    }
    activeTransactions.delete(event.transactionId);
  }
}

export function parseEventLog(raw: string): readonly FinancialEvent[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error: unknown) {
    throw new EventLogError('Saved financial event log is not valid JSON.', 'invalid-json', {
      cause: error,
    });
  }

  if (!isRecord(parsed) || parsed['schemaVersion'] !== 1) {
    throw new EventLogError(
      'Saved financial event log uses an unsupported version.',
      'unsupported-version',
    );
  }
  if (!Array.isArray(parsed['events'])) {
    throw new EventLogError('Saved financial event log is invalid.', 'invalid-event');
  }

  const events = parsed['events'].map(normalizeEvent);
  validateEventLog(events);
  return Object.freeze(events.map((event) => Object.freeze(canonicalEvent(event))));
}

export function serializeEventLog(events: readonly FinancialEvent[]): string {
  validateEventLog(events);
  return JSON.stringify({ schemaVersion: 1, events: events.map(canonicalEvent) });
}
