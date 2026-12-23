// Calendar arithmetic in the editor's local time. Clamp 31 Jan + 1 month to
// the last day of February instead of letting Date overflow into March.
export function extendDate(start: Date, months: number) {
  const d = new Date(start);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d;
}
export function localDateTime(d: Date) {
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
