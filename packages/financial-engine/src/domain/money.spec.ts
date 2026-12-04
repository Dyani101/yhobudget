import { describe, expect, it } from 'vitest';
import { allocateCents } from './allocation';
import { addCents, moneyCents, positiveMoneyCents } from './money';

describe('exact money arithmetic and allocation', () => {
  it('accepts safe integer cents and rejects invalid monetary values', () => {
    expect(moneyCents(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER);
    expect(() => moneyCents(1.25)).toThrow();
    expect(() => moneyCents(Number.NaN)).toThrow();
    expect(() => moneyCents(Number.POSITIVE_INFINITY)).toThrow();
    expect(() => moneyCents(-0)).toThrow();
    expect(() => positiveMoneyCents(0)).toThrow();
    expect(() => addCents(moneyCents(Number.MAX_SAFE_INTEGER), moneyCents(1))).toThrow();
  });

  it('allocates each tested total exactly and independently of input order', () => {
    const weights = [
      { key: 'rent', weight: 5 },
      { key: 'food', weight: 3 },
      { key: 'travel', weight: 2 },
    ];

    for (let total = 0; total <= 250; total += 1) {
      const expectedTotal = moneyCents(total);
      const allocated = allocateCents(expectedTotal, weights);
      const reversed = allocateCents(expectedTotal, [...weights].reverse());

      expect(allocated.reduce((sum, share) => sum + share.amountCents, 0)).toBe(total);
      expect(allocated).toEqual(reversed);
      expect(allocated.every((share) => share.amountCents >= 0)).toBe(true);
    }
  });

  it('uses a stable key order to distribute equal remainders', () => {
    expect(
      allocateCents(moneyCents(2), [
        { key: 'zeta', weight: 1 },
        { key: 'alpha', weight: 1 },
      ]),
    ).toEqual([
      { key: 'alpha', amountCents: moneyCents(1) },
      { key: 'zeta', amountCents: moneyCents(1) },
    ]);
  });

  it('reconciles an allocation at the maximum safe cent total', () => {
    const total = moneyCents(Number.MAX_SAFE_INTEGER);
    const shares = allocateCents(total, [
      { key: 'a', weight: Number.MAX_SAFE_INTEGER },
      { key: 'b', weight: Number.MAX_SAFE_INTEGER },
      { key: 'c', weight: 1 },
    ]);

    expect(shares.reduce((sum, share) => sum + share.amountCents, 0)).toBe(total);
  });

  it('rejects duplicate keys, invalid weights, and unreconciled empty allocations', () => {
    expect(() =>
      allocateCents(moneyCents(10), [
        { key: 'same', weight: 1 },
        { key: 'same', weight: 2 },
      ]),
    ).toThrow();
    expect(() => allocateCents(moneyCents(10), [{ key: 'food', weight: -1 }])).toThrow();
    expect(() => allocateCents(moneyCents(1), [])).toThrow();
    expect(() =>
      allocateCents(moneyCents(1), [
        { key: 'food', weight: 0 },
        { key: 'rent', weight: 0 },
      ]),
    ).toThrow();
  });
});
