import {
  ADMIN_FEE_CATEGORY_NAME,
  type RecurringRule,
  type SpendingInsight,
  type TransactionDetailed,
} from '@/core/models';
import { formatRupiah, getWeekKey, parseIsoDateTime } from './format';

const DUE_SOON_DAYS = 7;

/**
 * Generates up to 2 notable spending insight cards without any AI/cloud:
 * compares this week's spending per top-level category against the weekly average of the previous 4 weeks.
 * When the recorded spending history covers less than 2 weeks, falls back to the biggest category
 * this week plus the number of recurring bills due soon.
 */
export function computeWeeklyInsights(
  transactions: TransactionDetailed[],
  now: Date = new Date(),
  recurringRules: RecurringRule[] = []
): SpendingInsight[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayOffset = (startOfToday.getDay() + 6) % 7;
  const thisWeekStart = new Date(startOfToday);
  thisWeekStart.setDate(thisWeekStart.getDate() - dayOffset);

  const fourWeeksAgoStart = new Date(thisWeekStart);
  fourWeeksAgoStart.setDate(fourWeeksAgoStart.getDate() - 28);

  const thisWeekByCat = new Map<string, { name: string; amount: number }>();
  const prevFourByCat = new Map<string, { name: string; amount: number }>();
  const weeksWithSpend = new Set<string>();

  const addSpend = (
    map: Map<string, { name: string; amount: number }>,
    key: string,
    name: string,
    amount: number
  ) => {
    const existing = map.get(key);
    if (existing) {
      existing.amount += amount;
    } else {
      map.set(key, { name, amount });
    }
  };

  for (const tx of transactions) {
    const txDate = parseIsoDateTime(tx.date);
    if (Number.isNaN(txDate.getTime()) || txDate < fourWeeksAgoStart || txDate > now) continue;

    const isThisWeek = txDate >= thisWeekStart;
    const targetMap = isThisWeek ? thisWeekByCat : prevFourByCat;

    if (tx.type === 'expense') {
      const key = tx.parent_category_id || tx.category_id || 'other';
      const name = tx.parent_category_name || tx.category_name || 'Lainnya';
      addSpend(targetMap, key, name, tx.amount);
      weeksWithSpend.add(getWeekKey(txDate));
    } else if (tx.type === 'transfer' && tx.admin_fee > 0) {
      addSpend(targetMap, 'admin-fee', ADMIN_FEE_CATEGORY_NAME, tx.admin_fee);
      weeksWithSpend.add(getWeekKey(txDate));
    }
  }

  // Not enough history (<2 weeks) for a weekly-average comparison.
  if (weeksWithSpend.size < 2) {
    const fallback: SpendingInsight[] = [];
    const topEntry = Array.from(thisWeekByCat.entries()).sort(
      (a, b) => b[1].amount - a[1].amount
    )[0];

    if (topEntry) {
      const [key, entry] = topEntry;
      fallback.push({
        id: `insight-top-week-${key}`,
        categoryName: entry.name,
        severity: 'info',
        title: `${entry.name} jadi pengeluaran terbesar minggu ini`,
        detail: `Total ${formatRupiah(entry.amount)} tercatat untuk ${entry.name} minggu ini.`,
        percentChange: 0,
        thisWeekAmount: entry.amount,
        avgFourWeeksAmount: 0,
      });
    }

    const activeRules = recurringRules.filter((rule) => rule.is_active === 1);
    if (activeRules.length > 0) {
      const dueLimit = new Date(now.getTime() + DUE_SOON_DAYS * 24 * 60 * 60 * 1000);
      const dueSoon = activeRules.filter((rule) => {
        const runDate = parseIsoDateTime(rule.next_run_date);
        return !Number.isNaN(runDate.getTime()) && runDate.getTime() <= dueLimit.getTime();
      }).length;

      fallback.push({
        id: 'insight-recurring-soon',
        categoryName: 'Tagihan Rutin',
        severity: dueSoon > 0 ? 'warning' : 'info',
        title:
          dueSoon > 0
            ? `${dueSoon} tagihan rutin mendekati jatuh tempo`
            : 'Tidak ada tagihan rutin mendekati jatuh tempo',
        detail:
          dueSoon > 0
            ? `${dueSoon} dari ${activeRules.length} jadwal rutin aktif jatuh tempo dalam ${DUE_SOON_DAYS} hari ke depan.`
            : `Tidak ada jadwal rutin aktif yang jatuh tempo dalam ${DUE_SOON_DAYS} hari ke depan.`,
        percentChange: 0,
        thisWeekAmount: 0,
        avgFourWeeksAmount: 0,
      });
    }

    return fallback.slice(0, 2);
  }

  const candidates: Array<SpendingInsight & { score: number }> = [];

  for (const [key, thisWeek] of thisWeekByCat.entries()) {
    const prev = prevFourByCat.get(key);
    const avg = prev ? Math.round(prev.amount / 4) : 0;
    if (avg <= 0) continue;

    const diff = thisWeek.amount - avg;
    const percentChange = Math.round((diff / avg) * 100);

    if (percentChange > 20) {
      candidates.push({
        id: `insight-up-${key}`,
        categoryName: thisWeek.name,
        severity: 'warning',
        title: `${thisWeek.name} naik ${percentChange}%`,
        detail: `Minggu ini ${formatRupiah(thisWeek.amount)} vs rata-rata 4 minggu ${formatRupiah(avg)}.`,
        percentChange,
        thisWeekAmount: thisWeek.amount,
        avgFourWeeksAmount: avg,
        score: Math.abs(percentChange) + diff / 100_000,
      });
    } else if (percentChange < -15) {
      candidates.push({
        id: `insight-down-${key}`,
        categoryName: thisWeek.name,
        severity: 'info',
        title: `${thisWeek.name} lebih hemat ${Math.abs(percentChange)}%`,
        detail: `Minggu ini ${formatRupiah(thisWeek.amount)} dibanding rata-rata ${formatRupiah(avg)}.`,
        percentChange,
        thisWeekAmount: thisWeek.amount,
        avgFourWeeksAmount: avg,
        score: Math.abs(percentChange) * 0.6,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 2).map(({ score: _score, ...rest }) => rest);
}
