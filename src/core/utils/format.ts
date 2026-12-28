const MONTH_NAMES_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const DAY_NAMES_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export const HIDDEN_RUPIAH = 'Rp••••••';

export function formatRupiah(amount: number, showSign = false): string {
  const rounded = Math.round(amount);
  const abs = Math.abs(rounded);
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (rounded < 0) {
    return `-Rp${formatted}`;
  }
  if (showSign && rounded > 0) {
    return `+Rp${formatted}`;
  }
  return `Rp${formatted}`;
}

export function formatCompactRupiah(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}jt`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)}rb`;
  }
  return `${sign}${Math.round(abs)}`;
}

export function formatRupiahDisplay(
  amount: number,
  hideAmounts: boolean,
  showSign = false
): string {
  return hideAmounts ? HIDDEN_RUPIAH : formatRupiah(amount, showSign);
}

export function formatCompactRupiahDisplay(amount: number, hideAmounts: boolean): string {
  return hideAmounts ? HIDDEN_RUPIAH : formatCompactRupiah(amount);
}

export function maskRupiahText(text: string): string {
  return text.replace(/[-+]?Rp[\d.]+/g, HIDDEN_RUPIAH);
}

/**
 * Accepts rupiah-style numeric keywords such as `25000`, `25.000`, or `Rp 25.000`
 * and returns the integer amount for exact matching.
 */
export function parseAmountKeyword(keyword: string): number | null {
  const cleaned = keyword
    .trim()
    .replace(/^rp\.?\s*/i, '')
    .replace(/[.,\s]/g, '');
  if (!/^\d+$/.test(cleaned)) return null;
  const value = Number.parseInt(cleaned, 10);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function parseIntegerInput(raw: string): number {
  const cleaned = raw.replace(/[^0-9-]/g, '');
  if (!cleaned || cleaned === '-') return 0;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parseUnsignedIntegerInput(raw: string): number {
  const cleaned = raw.replace(/[^0-9]/g, '');
  if (!cleaned) return 0;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function formatThousandInput(raw: string, allowNegative = false): string {
  const trimmed = raw.trim();
  const isNegative = allowNegative && trimmed.startsWith('-');
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (!digits) return isNegative ? '-' : '';
  const strippedLeadingZeros = digits.replace(/^0+(?=\d)/, '');
  const formatted = strippedLeadingZeros.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return isNegative ? `-${formatted}` : formatted;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toIsoDateTime(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(
    date.getHours()
  )}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

export function toDateOnly(isoOrDate: string | Date): string {
  if (isoOrDate instanceof Date) {
    return `${isoOrDate.getFullYear()}-${pad2(isoOrDate.getMonth() + 1)}-${pad2(
      isoOrDate.getDate()
    )}`;
  }
  return isoOrDate.slice(0, 10);
}

export function parseIsoDateTime(iso: string): Date {
  const normalized = iso.trim().replace(' ', 'T');
  const [datePart, timePart = '00:00:00'] = normalized.split('T');
  const [y, m, d] = datePart.split('-').map((v) => Number.parseInt(v, 10));
  const [hh, mm, ss] = timePart.split(':').map((v) => Number.parseInt(v, 10));
  return new Date(y || 2025, (m || 1) - 1, d || 1, hh || 0, mm || 0, ss || 0);
}

export function getMonthKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function getMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split('-').map((v) => Number.parseInt(v, 10));
  const name = MONTH_NAMES_ID[(month || 1) - 1] || '';
  return `${name} ${year}`;
}

export function getShortMonthLabel(monthKey: string): string {
  const [, month] = monthKey.split('-').map((v) => Number.parseInt(v, 10));
  return MONTH_NAMES_ID[(month || 1) - 1] || monthKey;
}

export function getWeekKey(date: Date = new Date()): string {
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayNr = (target.getDay() + 6) % 7;
  target.setDate(target.getDate() - dayNr + 3);
  const firstThursday = new Date(target.getFullYear(), 0, 4);
  const diff = target.getTime() - firstThursday.getTime();
  const week = 1 + Math.round(diff / (7 * 24 * 60 * 60 * 1000));
  return `${target.getFullYear()}-W${pad2(week)}`;
}

export function getWeekStartEnd(weekKey: string): { start: string; end: string } {
  const match = /^(\d{4})-W(\d{2})$/.exec(weekKey);
  if (!match) {
    const now = new Date();
    const d = toDateOnly(now);
    return { start: d, end: d };
  }
  const year = Number.parseInt(match[1], 10);
  const week = Number.parseInt(match[2], 10);
  const jan4 = new Date(year, 0, 4);
  const dayNr = (jan4.getDay() + 6) % 7;
  const monday = new Date(year, 0, 4 - dayNr + (week - 1) * 7);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return {
    start: `${toDateOnly(monday)} 00:00:00`,
    end: `${toDateOnly(sunday)} 23:59:59`,
  };
}

export function getMonthStartEnd(monthKey: string): { start: string; end: string } {
  const [y, m] = monthKey.split('-').map((v) => Number.parseInt(v, 10));
  const lastDay = new Date(y, m, 0).getDate();
  return {
    start: `${y}-${pad2(m)}-01 00:00:00`,
    end: `${y}-${pad2(m)}-${pad2(lastDay)} 23:59:59`,
  };
}

export function getRemainingDaysInMonth(now: Date = new Date()): number {
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const remaining = lastDay - now.getDate() + 1;
  return Math.max(1, remaining);
}

export function getRecentMonthKeys(count: number, now: Date = new Date()): string[] {
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(getMonthKey(d));
  }
  return keys;
}

export function formatDateHeader(dateStr: string): string {
  const today = toDateOnly(new Date());
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = toDateOnly(yesterdayDate);
  const onlyDate = dateStr.slice(0, 10);

  const d = parseIsoDateTime(`${onlyDate} 12:00:00`);
  const readable = `${DAY_NAMES_ID[d.getDay()]}, ${d.getDate()} ${MONTH_NAMES_ID[d.getMonth()]} ${d.getFullYear()}`;
  if (onlyDate === today) return `Hari ini, ${d.getDate()} ${MONTH_NAMES_ID[d.getMonth()]}`;
  if (onlyDate === yesterday) return `Kemarin, ${d.getDate()} ${MONTH_NAMES_ID[d.getMonth()]}`;
  return readable;
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr) return '-';
  const d = parseIsoDateTime(dateStr);
  return `${d.getDate()} ${MONTH_NAMES_ID[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateTime(dateStr: string): string {
  if (!dateStr) return '-';
  const d = parseIsoDateTime(dateStr);
  return `${formatShortDate(dateStr)}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatTimeOnly(dateStr: string): string {
  if (!dateStr) return '--:--';
  const d = parseIsoDateTime(dateStr);
  if (Number.isNaN(d.getTime())) return '--:--';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatDateInputValue(dateStr: string): string {
  if (!dateStr) return '';
  const d = parseIsoDateTime(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function formatTimeInputValue(dateStr: string): string {
  if (!dateStr) return '';
  const d = parseIsoDateTime(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function formatDateInputMask(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function formatTimeInputMask(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

/**
 * Parses Indonesian `DD/MM/YYYY` + 24-hour `HH:mm` drafts into the stored
 * `YYYY-MM-DD HH:mm:ss` format. Returns null for incomplete/invalid values.
 */
export function parseIndonesianDateTime(dateText: string, timeText: string): string | null {
  const dateMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dateText.trim());
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeText.trim());
  if (!dateMatch || !timeMatch) return null;

  const day = Number.parseInt(dateMatch[1], 10);
  const month = Number.parseInt(dateMatch[2], 10);
  const year = Number.parseInt(dateMatch[3], 10);
  const hour = Number.parseInt(timeMatch[1], 10);
  const minute = Number.parseInt(timeMatch[2], 10);

  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  const check = new Date(year, month - 1, day, hour, minute, 0);
  if (
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day ||
    check.getHours() !== hour ||
    check.getMinutes() !== minute
  ) {
    return null;
  }

  return `${year}-${pad2(month)}-${pad2(day)} ${pad2(hour)}:${pad2(minute)}:00`;
}

/** Converts `YYYY-MM-DD HH:MM:SS` to the value format required by `<input type="datetime-local">`. */
export function toDateTimeLocalValue(dateStr: string): string {
  const d = parseIsoDateTime(dateStr);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(
    d.getMinutes()
  )}`;
}

export function fromDateTimeLocalValue(value: string): string {
  if (!value) return toIsoDateTime();
  const [datePart, timePart = '00:00'] = value.split('T');
  const [hh, mm] = timePart.split(':');
  return `${datePart} ${hh || '00'}:${mm || '00'}:00`;
}

export function addFrequency(
  isoDate: string,
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly'
): string {
  const d = parseIsoDateTime(isoDate);
  if (frequency === 'daily') d.setDate(d.getDate() + 1);
  else if (frequency === 'weekly') d.setDate(d.getDate() + 7);
  else if (frequency === 'monthly') d.setMonth(d.getMonth() + 1);
  else if (frequency === 'yearly') d.setFullYear(d.getFullYear() + 1);
  return toIsoDateTime(d);
}

export function daysSince(isoDate: string | null | undefined, now: Date = new Date()): number | null {
  if (!isoDate) return null;
  const parsed = parseIsoDateTime(isoDate);
  const diffMs = now.getTime() - parsed.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export function safeParseTags(raw: string | string[] | null | undefined): string[] {
  if (Array.isArray(raw)) return raw.filter((x) => typeof x === 'string' && x.trim().length > 0);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((x) => typeof x === 'string' && x.trim().length > 0);
    }
    return [];
  } catch {
    return [];
  }
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
