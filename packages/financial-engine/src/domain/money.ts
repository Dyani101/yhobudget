declare const moneyCentsBrand: unique symbol;

export type MoneyCents = number & { readonly [moneyCentsBrand]: 'MoneyCents' };

export class MoneyValueError extends Error {
  constructor(value: unknown) {
    super(`Invalid integer-cent amount: ${String(value)}`);
    this.name = 'MoneyValueError';
  }
}

export function isMoneyCents(value: unknown): value is MoneyCents {
  return typeof value === 'number' && Number.isSafeInteger(value) && !Object.is(value, -0);
}

export function moneyCents(value: number): MoneyCents {
  if (!isMoneyCents(value)) {
    throw new MoneyValueError(value);
  }
  return value;
}

export function positiveMoneyCents(value: number): MoneyCents {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new MoneyValueError(value);
  }
  return moneyCents(value);
}

export function addCents(left: MoneyCents, right: MoneyCents): MoneyCents {
  return moneyCents(left + right);
}

export function subtractCents(left: MoneyCents, right: MoneyCents): MoneyCents {
  return moneyCents(left - right);
}
