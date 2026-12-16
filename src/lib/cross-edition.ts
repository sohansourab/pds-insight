export const CROSS_EDITION_TOOLTIP =
  "cumulative(N) minus cumulative(N-1) does not equal monthly(N)";

export function crossEditionFlagKey(
  edition: string,
  measure: string,
  category: string,
  stateLabel: string,
): string {
  return `${edition}|${measure}|${category}|${stateLabel}`;
}
