const CODES: Record<string, number> = {
  SAVE10: 10,
  SAVE25: 25,
};

/** Returns discount percent for a code, or 0 if unknown. */
export function discountPercentForCode(code: string | undefined): number {
  if (!code) return 0;
  return CODES[code.toUpperCase()] ?? 0;
}

export function computeTotalCents(
  lineTotals: number[],
  discountPercent: number,
): number {
  const subtotal = lineTotals.reduce((a, b) => a + b, 0);
  const clamped = Math.min(100, Math.max(0, discountPercent));
  return Math.round(subtotal * (1 - clamped / 100));
}
