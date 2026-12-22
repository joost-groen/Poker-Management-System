import { dict, getLang } from './i18n.ts';

/** Cents → "€20" / "€1,012.50" in English, "20€" / "1.012,50€" in German. */
export function eur(cents: number): string {
  const abs = Math.abs(cents);
  const minus = cents < 0 ? '−' : '';
  const de = getLang() === 'de';
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, de ? '.' : ',');
  const s = abs % 100 === 0 ? whole : `${whole}${de ? ',' : '.'}${String(abs % 100).padStart(2, '0')}`;
  return de ? `${minus}${s}€` : `${minus}€${s}`;
}

/** For tight spots: "€1.6k" from a thousand up. */
export function shortEur(cents: number): string {
  if (Math.abs(cents) < 100_000) return eur(Math.round(cents / 100) * 100);
  const k = (cents / 100_000).toLocaleString(dict().locale, { maximumFractionDigits: 1 });
  return getLang() === 'de' ? `${k}k€` : `€${k}k`;
}

/** Whole euros, for averages. */
export const roundEur = (cents: number) => eur(Math.round(cents / 100) * 100);

/** Signed: "+€20", "−€5", "€0". */
export function signed(cents: number): string {
  return cents > 0 ? `+${eur(cents)}` : eur(cents);
}

export function tone(cents: number): 'pos' | 'neg' | '' {
  return cents > 0 ? 'pos' : cents < 0 ? 'neg' : '';
}

/** "12,5" / "12.50" / "12" / "12 €" → cents, or null when not a non-negative amount. */
export function parseEur(input: string): number | null {
  const s = input.trim().replace(',', '.').replace(/^€\s*|\s*€$/g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** Date formatters are slow to create and lists need hundreds of dates. */
const formatters = new Map<string, Intl.DateTimeFormat>();
function format(date: Date, key: string, options: Intl.DateTimeFormatOptions): string {
  const { locale } = dict();
  let f = formatters.get(key + locale);
  if (!f) formatters.set(key + locale, (f = new Intl.DateTimeFormat(locale, options)));
  return f.format(date);
}

/** "Sat 19 Dec"; other years say so: "Sat 20 Dec 2025". */
export function day(iso: string): string {
  const d = new Date(iso);
  return d.getFullYear() === new Date().getFullYear() ? format(d, 'day', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '') : fullDay(iso);
}

/** "Sat 19 Dec", whatever the year: for lists that name the year elsewhere. */
export const weekday = (iso: string) => format(new Date(iso), 'day', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');

export const fullDay = (iso: string) => format(new Date(iso), 'full', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace(',', '');

/** "19 Dec". */
export const shortDay = (date: string | Date) => format(new Date(date), 'short', { day: 'numeric', month: 'short' });

/** "Dec". */
export const month = (date: Date) => format(date, 'month', { month: 'short' });

/** "December", or "December 2025" for other years. */
export const longMonth = (date: Date, year = date.getFullYear() !== new Date().getFullYear()) =>
  year ? format(date, 'longyear', { month: 'long', year: 'numeric' }) : format(date, 'long', { month: 'long' });

export function time(iso: string): string {
  return new Date(iso).toLocaleTimeString(dict().locale, { hour: '2-digit', minute: '2-digit' });
}

/** 0.123 → "12%" (signed: "+12%"). */
export function percent(share: number, sign = false): string {
  const v = Math.round(share * 100);
  return `${sign && v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}%`;
}
