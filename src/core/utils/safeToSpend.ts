import type {
  RecurringRule,
  RecurringTemplateTx,
  SafeToSpendResult,
  SavingsGoal,
  WalletWithBalance,
} from '@/core/models';
import { addFrequency, getMonthKey, getRemainingDaysInMonth } from './format';

/**
 * (saldo dompet yang dihitung - sisa tagihan rutin bulan ini - kekurangan target tabungan jatuh tempo bulan ini) / sisa hari
 */
export function calculateSafeToSpend(
  wallets: WalletWithBalance[],
  recurringRules: RecurringRule[],
  savingsGoals: SavingsGoal[],
  now: Date = new Date()
): SafeToSpendResult {
  const currentMonthKey = getMonthKey(now);
  const remainingDays = getRemainingDaysInMonth(now);

  const eligibleBalance = wallets
    .filter((w) => w.is_archived === 0 && w.include_in_safe_to_spend === 1)
    .reduce((sum, w) => sum + w.current_balance, 0);

  let remainingRecurringThisMonth = 0;
  for (const rule of recurringRules) {
    if (rule.is_active !== 1) continue;
    let template: RecurringTemplateTx;
    try {
      template = JSON.parse(rule.template_tx) as RecurringTemplateTx;
    } catch {
      continue;
    }
    if (template.type !== 'expense' && template.type !== 'transfer') continue;
    const txCost = template.type === 'expense' ? template.amount : template.admin_fee || 0;
    if (txCost <= 0) continue;

    let cursor = rule.next_run_date;
    let guard = 0;
    while (cursor.slice(0, 7) === currentMonthKey && guard < 32) {
      remainingRecurringThisMonth += txCost;
      cursor = addFrequency(cursor, rule.frequency);
      guard += 1;
    }
  }

  let remainingGoalsDueThisMonth = 0;
  for (const goal of savingsGoals) {
    if (goal.is_completed === 1) continue;
    if (!goal.target_date) continue;
    if (goal.target_date.slice(0, 7) !== currentMonthKey) continue;
    const shortfall = Math.max(0, goal.target_amount - goal.current_amount);
    remainingGoalsDueThisMonth += shortfall;
  }

  const rawAvailable = eligibleBalance - remainingRecurringThisMonth - remainingGoalsDueThisMonth;
  const isDeficit = rawAvailable < 0;
  const dailyAmount = isDeficit ? 0 : Math.floor(rawAvailable / remainingDays);

  return {
    dailyAmount,
    rawAvailable,
    eligibleBalance,
    remainingRecurringThisMonth,
    remainingGoalsDueThisMonth,
    remainingDays,
    isDeficit,
    deficitAmount: isDeficit ? Math.abs(rawAvailable) : 0,
  };
}
