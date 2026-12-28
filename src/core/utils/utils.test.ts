import { describe, expect, it } from 'vitest';
import type {
  Category,
  RecurringRule,
  SavingsGoal,
  TransactionDetailed,
  Wallet,
  WalletWithBalance,
} from '@/core/models';
import { createPinHash, verifyPin } from '@/core/utils/crypto';
import {
  formatCompactRupiah,
  formatCompactRupiahDisplay,
  formatDateInputMask,
  formatDateInputValue,
  formatRupiah,
  formatRupiahDisplay,
  formatThousandInput,
  formatTimeInputMask,
  formatTimeInputValue,
  formatTimeOnly,
  HIDDEN_RUPIAH,
  maskRupiahText,
  parseAmountKeyword,
  parseIntegerInput,
  parseIndonesianDateTime,
  parseUnsignedIntegerInput,
  safeParseTags,
} from '@/core/utils/format';
import { computeWeeklyInsights } from '@/core/utils/insights';
import { parseQuickEntry } from '@/core/utils/quickParser';
import { calculateSafeToSpend } from '@/core/utils/safeToSpend';

const WALLETS: Wallet[] = [
  {
    id: 'w-tunai',
    name: 'Tunai',
    type: 'cash',
    initial_balance: 0,
    currency: 'IDR',
    include_in_safe_to_spend: 1,
    is_archived: 0,
  },
  {
    id: 'w-bca',
    name: 'BCA',
    type: 'bank',
    initial_balance: 0,
    currency: 'IDR',
    include_in_safe_to_spend: 1,
    is_archived: 0,
  },
  {
    id: 'w-gopay',
    name: 'GoPay',
    type: 'ewallet',
    initial_balance: 0,
    currency: 'IDR',
    include_in_safe_to_spend: 1,
    is_archived: 0,
  },
];

const CATEGORIES: Category[] = [
  {
    id: 'c-makan',
    name: 'Makan',
    type: 'expense',
    icon: 'restaurant-outline',
    color: '#C25934',
    parent_id: null,
    is_archived: 0,
  },
  {
    id: 'c-gaji',
    name: 'Gaji',
    type: 'income',
    icon: 'briefcase-outline',
    color: '#0F5C4D',
    parent_id: null,
    is_archived: 0,
  },
  {
    id: 'c-kopi',
    name: 'Kopi',
    type: 'expense',
    icon: 'cafe-outline',
    color: '#B07B18',
    parent_id: 'c-makan',
    is_archived: 0,
  },
];

describe('format helpers', () => {
  it('formats Rupiah with sign and negative support', () => {
    expect(formatRupiah(1_234_567)).toBe('Rp1.234.567');
    expect(formatRupiah(2_000, true)).toBe('+Rp2.000');
    expect(formatRupiah(-1_500)).toBe('-Rp1.500');
    expect(formatRupiah(0, true)).toBe('Rp0');
  });

  it('formats compact Rupiah for chart axes', () => {
    expect(formatCompactRupiah(2_500_000)).toBe('2.5jt');
    expect(formatCompactRupiah(1_000_000)).toBe('1jt');
    expect(formatCompactRupiah(350_000)).toBe('350rb');
    expect(formatCompactRupiah(1_500_000_000)).toBe('1.5M');
    expect(formatCompactRupiah(-250_000)).toBe('-250rb');
  });

  it('normalizes thousand input and integer parsing', () => {
    expect(formatThousandInput('0012345')).toBe('12.345');
    expect(formatThousandInput('-0012500', true)).toBe('-12.500');
    expect(formatThousandInput('-2500', false)).toBe('2.500');
    expect(formatThousandInput('abc')).toBe('');
    expect(parseIntegerInput('-2.500')).toBe(-2500);
    expect(parseIntegerInput('-')).toBe(0);
    expect(parseUnsignedIntegerInput('1.500.000')).toBe(1_500_000);
    expect(parseUnsignedIntegerInput('')).toBe(0);
  });

  it('parses stored tags safely', () => {
    expect(safeParseTags('["kerja","rutin"]')).toEqual(['kerja', 'rutin']);
    expect(safeParseTags('bukan json')).toEqual([]);
    expect(safeParseTags('["a", 2, ""]')).toEqual(['a']);
  });

  it('masks rupiah amounts and extracts numeric search keywords', () => {
    expect(formatRupiahDisplay(1_234_567, true)).toBe(HIDDEN_RUPIAH);
    expect(formatRupiahDisplay(2_000, false, true)).toBe('+Rp2.000');
    expect(formatRupiahDisplay(-1_500, true, true)).toBe(HIDDEN_RUPIAH);
    expect(formatCompactRupiahDisplay(2_500_000, true)).toBe(HIDDEN_RUPIAH);
    expect(formatCompactRupiahDisplay(2_500_000, false)).toBe('2.5jt');
    expect(maskRupiahText('Saldo Rp1.234.567 dan +Rp25.000')).toBe(
      `Saldo ${HIDDEN_RUPIAH} dan ${HIDDEN_RUPIAH}`
    );
    expect(parseAmountKeyword('25000')).toBe(25_000);
    expect(parseAmountKeyword('25.000')).toBe(25_000);
    expect(parseAmountKeyword('Rp 25.000')).toBe(25_000);
    expect(parseAmountKeyword('25rb')).toBeNull();
    expect(parseAmountKeyword('0')).toBeNull();
    expect(parseAmountKeyword('makan')).toBeNull();
  });

  it('formats Indonesian date/time inputs and validates them', () => {
    expect(formatDateInputValue('2026-06-12 14:05:00')).toBe('12/06/2026');
    expect(formatTimeInputValue('2026-06-12 14:05:00')).toBe('14:05');
    expect(formatDateInputMask('12062026')).toBe('12/06/2026');
    expect(formatDateInputMask('1206')).toBe('12/06');
    expect(formatTimeInputMask('1405')).toBe('14:05');
    expect(formatTimeInputMask('9')).toBe('9');
    expect(parseIndonesianDateTime('12/06/2026', '14:05')).toBe('2026-06-12 14:05:00');
    expect(parseIndonesianDateTime('31/02/2026', '14:05')).toBeNull();
    expect(parseIndonesianDateTime('12/06/2026', '24:00')).toBeNull();
    expect(parseIndonesianDateTime('12/6/2026', '14:05')).toBeNull();
    expect(formatTimeOnly('2026-06-12 14:05:00')).toBe('14:05');
  });
});

describe('parseQuickEntry', () => {
  it('parses an expense with wallet, amount, category keyword, and tag', () => {
    const parsed = parseQuickEntry('makan 25rb tunai #kerja', WALLETS, CATEGORIES);
    expect(parsed.type).toBe('expense');
    expect(parsed.amount).toBe(25_000);
    expect(parsed.walletId).toBe('w-tunai');
    expect(parsed.categoryId).toBe('c-makan');
    expect(parsed.tags).toEqual(['kerja']);
    expect(parsed.note).toContain('makan');
    expect(parsed.confidence).toBe('high');
  });

  it('matches exact sub-category names before keyword rules', () => {
    const parsed = parseQuickEntry('Kopi 18k BCA', WALLETS, CATEGORIES);
    expect(parsed.categoryId).toBe('c-kopi');
    expect(parsed.walletId).toBe('w-bca');
    expect(parsed.amount).toBe(18_000);
  });

  it('parses income with juta suffix', () => {
    const parsed = parseQuickEntry('gaji 5jt bca', WALLETS, CATEGORIES);
    expect(parsed.type).toBe('income');
    expect(parsed.amount).toBe(5_000_000);
    expect(parsed.walletId).toBe('w-bca');
    expect(parsed.categoryId).toBe('c-gaji');
  });

  it('parses transfers with admin fee and source/target wallets', () => {
    const parsed = parseQuickEntry('transfer 200rb bca ke gopay admin 2500', WALLETS, CATEGORIES);
    expect(parsed.type).toBe('transfer');
    expect(parsed.amount).toBe(200_000);
    expect(parsed.adminFee).toBe(2_500);
    expect(parsed.walletId).toBe('w-bca');
    expect(parsed.toWalletId).toBe('w-gopay');
    expect(parsed.categoryId).toBeNull();
  });

  it('falls back to the first active wallet for plain input', () => {
    const parsed = parseQuickEntry('makan siang 45k', WALLETS, CATEGORIES);
    expect(parsed.type).toBe('expense');
    expect(parsed.amount).toBe(45_000);
    expect(parsed.walletId).toBe('w-tunai');
    expect(parsed.categoryId).toBe('c-makan');
  });
});

describe('PIN hashing', () => {
  it('verifies the correct PIN and rejects wrong PINs', async () => {
    const { hash, salt } = await createPinHash('1234');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await verifyPin('1234', hash, salt)).toBe(true);
    expect(await verifyPin('4321', hash, salt)).toBe(false);
    expect(await verifyPin('1234', hash, 'salt-lain')).toBe(false);
    expect(await verifyPin('1234', '', '')).toBe(false);
  });

  it('uses a unique salt per PIN hash', async () => {
    const first = await createPinHash('123456');
    const second = await createPinHash('123456');
    expect(first.salt).not.toBe(second.salt);
    expect(first.hash).not.toBe(second.hash);
  });
});

function wallet(id: string, balance: number, overrides: Partial<WalletWithBalance> = {}): WalletWithBalance {
  return {
    id,
    name: id,
    type: 'bank',
    initial_balance: 0,
    currency: 'IDR',
    include_in_safe_to_spend: 1,
    is_archived: 0,
    current_balance: balance,
    tx_count: 0,
    ...overrides,
  };
}

function recurringRule(
  id: string,
  template: Record<string, unknown>,
  nextRun: string,
  frequency: RecurringRule['frequency'] = 'monthly',
  isActive: number | boolean = 1
): RecurringRule {
  return {
    id,
    template_tx: JSON.stringify(template),
    frequency,
    next_run_date: nextRun,
    is_active: isActive ? 1 : 0,
  };
}

describe('calculateSafeToSpend', () => {
  const now = new Date(2026, 5, 10, 12, 0, 0); // 10 Juni 2026
  const wallets: WalletWithBalance[] = [
    wallet('utama', 1_000_000),
    wallet('cadangan', 500_000),
    wallet('investasi', 2_000_000, { include_in_safe_to_spend: 0 }),
    wallet('arsip', 9_000_000, { is_archived: 1 }),
  ];
  const rules: RecurringRule[] = [
    recurringRule(
      'r-listrik',
      { type: 'expense', amount: 100_000, admin_fee: 0, wallet_id: 'utama' },
      '2026-06-15 08:00:00'
    ),
    recurringRule(
      'r-transfer',
      { type: 'transfer', amount: 500_000, admin_fee: 5_000, wallet_id: 'utama', to_wallet_id: 'cadangan' },
      '2026-06-20 08:00:00'
    ),
    recurringRule(
      'r-nonaktif',
      { type: 'expense', amount: 400_000, admin_fee: 0, wallet_id: 'utama' },
      '2026-06-12 08:00:00',
      'monthly',
      false
    ),
    recurringRule(
      'r-bulan-depan',
      { type: 'expense', amount: 700_000, admin_fee: 0, wallet_id: 'utama' },
      '2026-07-01 08:00:00'
    ),
    recurringRule(
      'r-pemasukan',
      { type: 'income', amount: 3_000_000, admin_fee: 0, wallet_id: 'utama' },
      '2026-06-25 08:00:00'
    ),
  ];
  const goals: SavingsGoal[] = [
    {
      id: 'g-darurat',
      name: 'Dana Darurat',
      target_amount: 400_000,
      current_amount: 150_000,
      target_date: '2026-06-30',
      wallet_id: null,
      is_completed: 0,
    },
    {
      id: 'g-selesai',
      name: 'Selesai',
      target_amount: 1_000_000,
      current_amount: 1_000_000,
      target_date: '2026-06-30',
      wallet_id: null,
      is_completed: 1,
    },
    {
      id: 'g-nanti',
      name: 'Liburan',
      target_amount: 2_000_000,
      current_amount: 0,
      target_date: '2026-08-01',
      wallet_id: null,
      is_completed: 0,
    },
    {
      id: 'g-tanpa-tanggal',
      name: 'Tanpa Tenggat',
      target_amount: 500_000,
      current_amount: 0,
      target_date: null,
      wallet_id: null,
      is_completed: 0,
    },
  ];

  it('subtracts recurring bills and due goals from eligible wallets', () => {
    const result = calculateSafeToSpend(wallets, rules, goals, now);
    expect(result.eligibleBalance).toBe(1_500_000);
    expect(result.remainingRecurringThisMonth).toBe(105_000);
    expect(result.remainingGoalsDueThisMonth).toBe(250_000);
    expect(result.remainingDays).toBe(21);
    expect(result.rawAvailable).toBe(1_145_000);
    expect(result.dailyAmount).toBe(54_523);
    expect(result.isDeficit).toBe(false);
    expect(result.deficitAmount).toBe(0);
  });

  it('reports deficit and zero daily amount when obligations exceed balance', () => {
    const result = calculateSafeToSpend([wallet('utama', 50_000)], rules, goals, now);
    expect(result.isDeficit).toBe(true);
    expect(result.rawAvailable).toBe(-305_000);
    expect(result.dailyAmount).toBe(0);
    expect(result.deficitAmount).toBe(305_000);
  });
});

function tx(partial: Partial<TransactionDetailed>): TransactionDetailed {
  return {
    id: Math.random().toString(36).slice(2),
    type: 'expense',
    amount: 0,
    admin_fee: 0,
    wallet_id: 'w',
    to_wallet_id: null,
    category_id: null,
    date: '2026-05-20 10:00:00',
    note: '',
    tags: '[]',
    wallet_name: 'Tunai',
    to_wallet_name: null,
    category_name: null,
    category_icon: null,
    category_color: null,
    parent_category_id: null,
    parent_category_name: null,
    ...partial,
  };
}

describe('computeWeeklyInsights', () => {
  const now = new Date(2026, 5, 12, 12, 0, 0); // Jumat, 12 Juni 2026
  const previousWeeks = ['2026-05-18', '2026-05-25', '2026-06-01', '2026-06-02'];

  const buildHistory = (categoryId: string, name: string, amount: number) =>
    previousWeeks.map((date) =>
      tx({
        type: 'expense',
        amount,
        date: `${date} 10:00:00`,
        category_id: `${categoryId}-child`,
        parent_category_id: categoryId,
        parent_category_name: name,
      })
    );

  it('flags categories spending above or below their four-week average', () => {
    const transactions: TransactionDetailed[] = [
      ...buildHistory('c-makan', 'Makan', 100_000),
      tx({
        amount: 300_000,
        date: '2026-06-09 12:00:00',
        category_id: 'c-makan-child',
        parent_category_id: 'c-makan',
        parent_category_name: 'Makan',
      }),
      ...buildHistory('c-transport', 'Transportasi', 100_000),
      tx({
        amount: 20_000,
        date: '2026-06-10 08:00:00',
        category_id: 'c-transport-child',
        parent_category_id: 'c-transport',
        parent_category_name: 'Transportasi',
      }),
    ];

    const insights = computeWeeklyInsights(transactions, now);
    expect(insights).toHaveLength(2);
    expect(insights[0]).toMatchObject({
      categoryName: 'Makan',
      severity: 'warning',
      percentChange: 200,
      thisWeekAmount: 300_000,
      avgFourWeeksAmount: 100_000,
    });
    expect(insights[1]).toMatchObject({
      categoryName: 'Transportasi',
      severity: 'info',
      percentChange: -80,
      thisWeekAmount: 20_000,
      avgFourWeeksAmount: 100_000,
    });
  });

  it('does not flag changes inside the 20% rise and 15% drop thresholds', () => {
    const transactions: TransactionDetailed[] = [
      ...buildHistory('c-makan', 'Makan', 100_000),
      tx({
        amount: 120_000,
        date: '2026-06-09 12:00:00',
        category_id: 'c-makan-child',
        parent_category_id: 'c-makan',
        parent_category_name: 'Makan',
      }),
      ...buildHistory('c-transport', 'Transportasi', 100_000),
      tx({
        amount: 85_000,
        date: '2026-06-10 08:00:00',
        category_id: 'c-transport-child',
        parent_category_id: 'c-transport',
        parent_category_name: 'Transportasi',
      }),
    ];

    expect(computeWeeklyInsights(transactions, now)).toEqual([]);
  });

  it('falls back to the top category this week and due recurring bills when history is short', () => {
    const transactions: TransactionDetailed[] = [
      tx({
        amount: 120_000,
        date: '2026-06-09 10:00:00',
        parent_category_id: 'c-makan',
        parent_category_name: 'Makan',
      }),
      tx({
        amount: 45_000,
        date: '2026-06-10 10:00:00',
        parent_category_id: 'c-transport',
        parent_category_name: 'Transportasi',
      }),
    ];
    const rules: RecurringRule[] = [
      recurringRule(
        'r-listrik',
        { type: 'expense', amount: 150_000, admin_fee: 0, wallet_id: 'w-tunai' },
        '2026-06-15 08:00:00'
      ),
      recurringRule(
        'r-liburan',
        { type: 'expense', amount: 500_000, admin_fee: 0, wallet_id: 'w-tunai' },
        '2026-06-25 08:00:00'
      ),
      recurringRule(
        'r-nonaktif',
        { type: 'expense', amount: 50_000, admin_fee: 0, wallet_id: 'w-tunai' },
        '2026-06-13 08:00:00',
        'monthly',
        false
      ),
    ];

    const insights = computeWeeklyInsights(transactions, now, rules);
    expect(insights).toHaveLength(2);
    expect(insights[0]).toMatchObject({
      categoryName: 'Makan',
      severity: 'info',
      thisWeekAmount: 120_000,
    });
    expect(insights[1]).toMatchObject({
      id: 'insight-recurring-soon',
      severity: 'warning',
    });
    expect(insights[1].title).toContain('1 tagihan rutin');
  });

  it('counts transfer admin fees as Biaya Admin spending', () => {
    const transactions: TransactionDetailed[] = [
      ...previousWeeks.map((date) =>
        tx({
          type: 'transfer',
          amount: 500_000,
          admin_fee: 5_000,
          date: `${date} 09:00:00`,
          category_id: 'c-admin',
          parent_category_id: 'c-admin',
          parent_category_name: 'Biaya Admin',
        })
      ),
      tx({
        type: 'transfer',
        amount: 500_000,
        admin_fee: 30_000,
        date: '2026-06-11 09:00:00',
        category_id: 'c-admin',
        parent_category_id: 'c-admin',
        parent_category_name: 'Biaya Admin',
      }),
    ];

    const insights = computeWeeklyInsights(transactions, now);
    expect(insights[0]).toMatchObject({
      categoryName: 'Biaya Admin',
      severity: 'warning',
      thisWeekAmount: 30_000,
      avgFourWeeksAmount: 5_000,
      percentChange: 500,
    });
  });

  it('ignores income and transactions older than four weeks', () => {
    const transactions: TransactionDetailed[] = [
      tx({ type: 'income', amount: 5_000_000, date: '2026-06-10 09:00:00' }),
      tx({ amount: 900_000, date: '2026-04-01 09:00:00', parent_category_id: 'c-makan' }),
    ];
    expect(computeWeeklyInsights(transactions, now)).toEqual([]);
  });
});
