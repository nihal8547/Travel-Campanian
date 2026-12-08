import { describe, expect, it } from 'vitest';
import { normalizePhone } from './phone.ts';

describe('normalizePhone', () => {
  it('handles Qatar, India and bad input', () => {
    expect(normalizePhone('5512 3456')).toBe('+97455123456');
    expect(normalizePhone('+974 5512-3456')).toBe('+97455123456');
    expect(normalizePhone('0091 98765 43210')).toBe('+919876543210');
    expect(normalizePhone('abc')).toBeNull();
    expect(normalizePhone('123')).toBeNull();
  });
});
