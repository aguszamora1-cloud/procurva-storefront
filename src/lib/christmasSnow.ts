// null means enabled without an end date; undefined means disabled.
export function resolveChristmasSnow(enabled: unknown, until: unknown): number | null | undefined {
  if (enabled !== true) return undefined;
  if (until == null || until === '') return null;
  if (typeof until !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return undefined;

  const day = new Date(until + 'T00:00:00Z');
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== until) return undefined;

  // Keep the effect visible through the selected date in Argentina (UTC−3).
  return Date.parse(until + 'T23:59:59.999-03:00') + 1;
}
