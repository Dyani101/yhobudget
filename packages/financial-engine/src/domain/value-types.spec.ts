import { describe, expect, it } from 'vitest';
import { addDays, addMonthsFromAnchor, instant, isInstant, localDate } from './value-types';

describe('canonical financial date values', () => {
  it('uses proleptic Gregorian leap-year rules', () => {
    expect(localDate('2000-02-29')).toBe('2000-02-29');
    expect(() => localDate('1900-02-29')).toThrow();
    expect(() => localDate('0000-01-01')).toThrow();
    expect(() => localDate('2026-02-30')).toThrow();
  });

  it('adds days without relying on local timezone transitions', () => {
    expect(addDays(localDate('2024-02-28'), 1)).toBe('2024-02-29');
    expect(addDays(localDate('2024-02-29'), 1)).toBe('2024-03-01');
    expect(addDays(localDate('2026-01-01'), -1)).toBe('2025-12-31');
    expect(() => addDays(localDate('2026-01-01'), 1.5)).toThrow();
  });

  it('clamps month arithmetic to the original day anchor', () => {
    const januaryEnd = localDate('2026-01-31');

    expect(addMonthsFromAnchor(januaryEnd, 1)).toBe('2026-02-28');
    expect(addMonthsFromAnchor(januaryEnd, 2)).toBe('2026-03-31');
  });

  it('requires canonical UTC instants with milliseconds', () => {
    expect(instant('2026-09-15T12:30:45.123Z')).toBe('2026-09-15T12:30:45.123Z');
    expect(isInstant('2026-09-15T12:30:45Z')).toBe(false);
    expect(isInstant('2026-09-15T12:30:45.123+02:00')).toBe(false);
    expect(isInstant('2026-02-30T12:30:45.123Z')).toBe(false);
  });
});
