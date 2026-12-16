const QUANTITY_PATTERN = /^(0|[1-9]\d*)(?:\.(\d{1,3}))?$/;

export function parseThousandths(value: string): bigint | null {
  const match = QUANTITY_PATTERN.exec(value);
  if (!match) return null;
  const fraction = (match[2] ?? "").padEnd(3, "0");
  return BigInt(match[1]) * 1000n + BigInt(fraction);
}

/**
 * `100 × offtake / allocation` for matched geography, scheme, commodity and
 * period. Returns null when either input is missing or allocation is zero;
 * a zero denominator is never turned into a rate.
 */
export function offtakeAllocationRatio(
  offtake: string | null,
  allocation: string | null,
): string | null {
  if (offtake === null || allocation === null) return null;
  const offtakeThousandths = parseThousandths(offtake);
  const allocationThousandths = parseThousandths(allocation);
  if (offtakeThousandths === null || allocationThousandths === null) return null;
  if (allocationThousandths === 0n) return null;
  const tenthsOfPercent = (offtakeThousandths * 1000n + allocationThousandths / 2n)
    / allocationThousandths;
  return `${tenthsOfPercent / 10n}.${tenthsOfPercent % 10n}%`;
}
