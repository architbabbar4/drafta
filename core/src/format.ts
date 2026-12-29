/** Numbers and times the way people in India read them. */
const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const one = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

export const num = (n: number): string => (Number.isFinite(n) ? whole.format(Math.round(n) + 0) : '–');
export const num1 = (n: number): string => (Number.isFinite(n) ? one.format(n) : '–');
export const rupees = (n: number): string => (!Number.isFinite(n) ? '–' : n < 0 ? `−₹${whole.format(Math.abs(Math.round(n)))}` : `₹${whole.format(Math.round(n))}`);
/** ₹4.5 lakh, ₹1.2 crore. Falls back to plain rupees under a lakh. */
export const lakh = (n: number): string => {
  const a = Math.abs(n), sign = n < 0 ? '−' : '';
  if (a >= 1e7) return `${sign}₹${one.format(a / 1e7)} crore`;
  if (a >= 1e5) return `${sign}₹${one.format(a / 1e5)} lakh`;
  return rupees(n);
};
export const percent = (fraction: number): string => `${whole.format(Math.round(fraction * 100))}%`;
export const km = (n: number): string => `${one.format(n)} km`;
export const mins = (n: number): string => (Number.isFinite(n) ? `${whole.format(Math.round(n))} min` : '–');

/** Wall-clock minutes → "5:20 am" */
export const clock = (at: number): string => {
  const m = ((at % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60), mm = Math.floor(m % 60);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(mm).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
/** 0 = Monday 00:00 … 167 = Sunday 23:00. 1970-01-01 was a Thursday. */
export const hourOfWeek = (at: number): number => {
  const day = Math.floor(at / 1440);
  const dow = (((day + 3) % 7) + 7) % 7;
  return dow * 24 + Math.floor((((at % 1440) + 1440) % 1440) / 60);
};
export const list = (items: string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
export const plural = (n: number, one: string, many = `${one}s`): string => `${num(n)} ${Math.round(n) === 1 ? one : many}`;

/** How many hours the week slider covers. */
export const WEEK_SPAN = 6;
const oclock = (h: number): string => (h % 24 === 0 ? 'midnight' : h % 24 === 12 ? 'noon' : `${h % 12} ${h % 24 < 12 ? 'am' : 'pm'}`);
/** "Monday, 8 am to 2 pm", from an hour of the week (0 is Monday midnight). */
export const spanName = (start: number): string => `${DAYS[Math.floor(start / 24)]}, ${oclock(start)} to ${oclock(start + WEEK_SPAN)}`;
/** Adds up the hours the slider covers. */
export const spanSum = (hours: number[], start: number): number => hours.slice(start, start + WEEK_SPAN).reduce((a, b) => a + b, 0);
