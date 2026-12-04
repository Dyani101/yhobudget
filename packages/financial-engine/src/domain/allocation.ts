import { isMoneyCents, MoneyCents, moneyCents } from './money';

export interface AllocationWeight {
  key: string;
  weight: number;
}

export interface AllocationShare {
  key: string;
  amountCents: MoneyCents;
}

function compareStrings(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export function allocateCents(
  totalCents: MoneyCents,
  allocations: readonly AllocationWeight[],
): AllocationShare[] {
  if (!isMoneyCents(totalCents) || totalCents < 0) {
    throw new RangeError('Allocation total must be a non-negative safe integer.');
  }

  const sorted = [...allocations].sort((left, right) => compareStrings(left.key, right.key));
  const keys = new Set<string>();
  for (const allocation of sorted) {
    if (!allocation.key.trim() || keys.has(allocation.key)) {
      throw new RangeError('Allocation keys must be non-empty and unique.');
    }
    if (
      !Number.isSafeInteger(allocation.weight) ||
      Object.is(allocation.weight, -0) ||
      allocation.weight < 0
    ) {
      throw new RangeError('Allocation weights must be non-negative safe integers.');
    }
    keys.add(allocation.key);
  }

  if (sorted.length === 0) {
    if (totalCents === 0) {
      return [];
    }
    throw new RangeError('A positive total requires at least one allocation.');
  }

  const totalWeight = sorted.reduce((sum, item) => sum + BigInt(item.weight), 0n);
  if (totalWeight === 0n) {
    if (totalCents === 0) {
      return sorted.map(({ key }) => ({ key, amountCents: moneyCents(0) }));
    }
    throw new RangeError('A positive total requires a positive allocation weight.');
  }

  let allocated = 0n;
  const shares = sorted.map(({ key, weight }) => {
    const numerator = BigInt(totalCents) * BigInt(weight);
    const amount = numerator / totalWeight;
    const remainder = numerator % totalWeight;
    allocated += amount;
    return { key, amount, remainder };
  });

  let centsRemaining = BigInt(totalCents) - allocated;
  const remainderOrder = [...shares].sort(
    (left, right) =>
      (left.remainder > right.remainder ? -1 : left.remainder < right.remainder ? 1 : 0) ||
      compareStrings(left.key, right.key),
  );
  for (const share of remainderOrder) {
    if (centsRemaining === 0n) {
      break;
    }
    share.amount += 1n;
    centsRemaining -= 1n;
  }

  return shares.map(({ key, amount }) => ({
    key,
    amountCents: moneyCents(Number(amount)),
  }));
}
