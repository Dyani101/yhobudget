import {
  EventLogError,
  FinancialEvent,
  FinancialEventDraft,
  TransactionPosted,
  validateEventLog,
} from './events';

export interface FinancialEventStore {
  readAll(): readonly FinancialEvent[];
  append(draft: FinancialEventDraft): FinancialEvent;
  appendMany(drafts: readonly FinancialEventDraft[]): FinancialEvent[];
}

function freezeEvent(event: FinancialEvent): FinancialEvent {
  return Object.freeze({ ...event });
}

function eventAsDraft(event: FinancialEvent): FinancialEventDraft {
  if (event.kind === 'transaction-posted') {
    return {
      kind: event.kind,
      eventId: event.eventId,
      recordedAt: event.recordedAt,
      effectiveDate: event.effectiveDate,
      transactionId: event.transactionId,
      direction: event.direction,
      amountCents: event.amountCents,
      categoryId: event.categoryId,
      description: event.description,
    };
  }
  return {
    kind: event.kind,
    eventId: event.eventId,
    recordedAt: event.recordedAt,
    effectiveDate: event.effectiveDate,
    transactionId: event.transactionId,
    reversesEventId: event.reversesEventId,
    reason: event.reason,
  };
}

function withSequence(draft: FinancialEventDraft, sequence: number): FinancialEvent {
  if (draft.kind === 'transaction-posted') {
    return { ...draft, sequence };
  }
  return { ...draft, sequence };
}

export class InMemoryEventStore implements FinancialEventStore {
  private readonly events: FinancialEvent[];

  constructor(events: readonly FinancialEvent[] = []) {
    validateEventLog(events);
    this.events = events.map(freezeEvent);
  }

  readAll(): readonly FinancialEvent[] {
    return this.events.map(freezeEvent);
  }

  append(draft: FinancialEventDraft): FinancialEvent {
    const [event] = this.appendMany([draft]);
    if (!event) {
      throw new EventLogError('Appending an event produced no result.', 'invalid-event');
    }
    return event;
  }

  appendMany(drafts: readonly FinancialEventDraft[]): FinancialEvent[] {
    if (drafts.length === 0) {
      return [];
    }

    const previousEvents = drafts.map((draft) =>
      this.events.find((event) => event.eventId === draft.eventId),
    );
    const existingCount = previousEvents.filter((event) => event !== undefined).length;

    if (existingCount > 0) {
      if (existingCount !== drafts.length) {
        throw new EventLogError('Only part of an event batch is already stored.', 'duplicate-id');
      }

      const retries = drafts.map((draft, index) => {
        const existing = previousEvents[index];
        if (!existing) {
          throw new EventLogError('Event batch retry is incomplete.', 'duplicate-id');
        }
        const repeated = withSequence(draft, existing.sequence);
        const replacementLog = this.events.map((event) =>
          event.eventId === existing.eventId ? repeated : event,
        );
        validateEventLog(replacementLog);
        if (JSON.stringify(eventAsDraft(existing)) !== JSON.stringify(eventAsDraft(repeated))) {
          throw new EventLogError(
            'Event identifier was reused with different content.',
            'duplicate-id',
          );
        }
        return freezeEvent(existing);
      });

      if (
        retries.some(
          (event, index) => index > 0 && event.sequence !== (retries[index - 1]?.sequence ?? 0) + 1,
        )
      ) {
        throw new EventLogError('Retried event batch is not contiguous.', 'invalid-order');
      }
      return retries;
    }

    const additions = drafts.map((draft, index) =>
      withSequence(draft, this.events.length + index + 1),
    );
    validateEventLog([...this.events, ...additions]);
    const frozen = additions.map(freezeEvent);
    this.events.push(...frozen);
    return frozen.map(freezeEvent);
  }
}
