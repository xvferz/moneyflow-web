import type { RecurringRule, RecurringTemplateTx } from '@/core/models';
import { formatRupiah, parseIsoDateTime } from '@/core/utils/format';

export function fallbackRecurringTemplate(): RecurringTemplateTx {
  return {
    type: 'expense',
    amount: 0,
    admin_fee: 0,
    wallet_id: '',
    to_wallet_id: null,
    category_id: null,
    note: 'Tagihan rutin',
    tags: [],
  };
}

export function parseRecurringTemplate(rule: RecurringRule): RecurringTemplateTx {
  try {
    const parsed = JSON.parse(rule.template_tx) as Partial<RecurringTemplateTx>;
    if (parsed && typeof parsed === 'object') {
      return { ...fallbackRecurringTemplate(), ...parsed };
    }
  } catch {
    // Older or hand-edited rows fall back to a neutral template.
  }
  return fallbackRecurringTemplate();
}

export function isRecurringRuleDue(rule: RecurringRule, now: Date = new Date()): boolean {
  if (rule.is_active !== 1) return false;
  const due = parseIsoDateTime(rule.next_run_date);
  return !Number.isNaN(due.getTime()) && due.getTime() <= now.getTime();
}

export function getDueRecurringRules(rules: RecurringRule[], now: Date = new Date()): RecurringRule[] {
  return rules.filter((rule) => isRecurringRuleDue(rule, now));
}

export function describeRecurringReminder(rule: RecurringRule): string {
  const tpl = parseRecurringTemplate(rule);
  return `${tpl.note || 'Transaksi rutin'} sebesar ${formatRupiah(tpl.amount)} sudah jatuh tempo.`;
}
