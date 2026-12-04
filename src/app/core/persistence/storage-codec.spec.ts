import { createSampleData } from '../../domain/sample-data';
import { BudgetData } from '../../domain/models/budget.models';
import { decodeStoredData, encodeStoredData, StoredDataError } from './storage-codec';

describe('stored budget data codec', () => {
  it('round-trips the versioned data envelope', () => {
    const data = createSampleData(new Date(2026, 0, 10));

    expect(decodeStoredData(encodeStoredData(data))).toEqual(data);
  });

  it('rejects malformed JSON and unsupported schema versions explicitly', () => {
    expect(() => decodeStoredData('{')).toThrowError(
      expect.objectContaining({ reason: 'invalid-json' }),
    );
    expect(() => decodeStoredData('{"schemaVersion":2,"data":{}}')).toThrowError(
      expect.objectContaining({ reason: 'unsupported-version' }),
    );
  });

  it('rejects unsafe monetary values before saving', () => {
    const data: BudgetData = createSampleData(new Date(2026, 0, 10));
    const transaction = data.transactions[0];
    if (!transaction) {
      throw new Error('Expected synthetic sample transaction.');
    }
    transaction.amountCents = 12.5;

    expect(() => encodeStoredData(data)).toThrowError(
      expect.objectContaining<Partial<StoredDataError>>({ reason: 'invalid-data' }),
    );
  });

  it('rejects impossible calendar dates in persisted transactions', () => {
    const data: BudgetData = createSampleData(new Date(2026, 0, 10));
    const transaction = data.transactions[0];
    if (!transaction) {
      throw new Error('Expected synthetic sample transaction.');
    }
    transaction.date = '2026-02-30';

    expect(() => encodeStoredData(data)).toThrowError(StoredDataError);
  });
});
