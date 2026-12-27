import type {
  Budget,
  Category,
  RecurringRule,
  RecurringTemplateTx,
  SavingsGoal,
  Transaction,
  Wallet,
} from '@/core/models';
import {
  getMonthKey,
  getMonthStartEnd,
  getWeekKey,
  getWeekStartEnd,
  toIsoDateTime,
} from '@/core/utils/format';
import { DEFAULT_CATEGORIES, DEFAULT_WALLET_ID } from './seed';
import { getDb, runInTransaction, type DbConnection } from './index';

export interface SampleDataset {
  wallets: Wallet[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  savings_goals: SavingsGoal[];
  recurring_rules: RecurringRule[];
}

export interface SampleSummary {
  wallets: number;
  categories: number;
  transactions: number;
  budgets: number;
  savingsGoals: number;
  recurringRules: number;
}

const ID = (prefix: string, n: number) =>
  `${prefix}0000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const WALLET_IDS = {
  bca: ID('20000000', 1),
  gopay: ID('20000000', 2),
  tunai: ID('20000000', 3),
  darurat: ID('20000000', 4),
} as const;

const SUBCATEGORY_IDS = {
  kopi: ID('11000000', 1),
  belanjaHarian: ID('11000000', 2),
  ojek: ID('11000000', 3),
  bensin: ID('11000000', 4),
  listrik: ID('11000000', 5),
  langganan: ID('11000000', 6),
  freelance: ID('11000000', 7),
} as const;

const CATEGORY_BY_NAME = new Map(DEFAULT_CATEGORIES.map((c) => [c.name, c.id]));

function defaultCategoryId(name: string): string {
  const id = CATEGORY_BY_NAME.get(name);
  if (!id) throw new Error(`Kategori bawaan tidak ditemukan: ${name}`);
  return id;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function dateTime(y: number, monthIndex: number, day: number, hour: number, minute: number): string {
  return `${y}-${pad2(monthIndex + 1)}-${pad2(day)} ${pad2(hour)}:${pad2(minute)}:00`;
}

function dateOnly(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

// Small deterministic PRNG so every "Muat data contoh" click produces the same
// realistic ledger, which keeps tests and portfolio screenshots reproducible.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ceilTo(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

function floorTo(value: number, step: number): number {
  return Math.floor(value / step) * step;
}

function buildCategories(): Category[] {
  const defaults: Category[] = DEFAULT_CATEGORIES.map((c) => ({
    id: c.id,
    name: c.name,
    type: c.type,
    icon: c.icon,
    color: c.color,
    parent_id: c.parent_id,
    is_archived: 0,
  }));

  const sub = (
    id: string,
    name: string,
    parentName: string,
    color: string,
    icon = 'pricetag-outline'
  ): Category => ({
    id,
    name,
    type: 'expense',
    icon,
    color,
    parent_id: defaultCategoryId(parentName),
    is_archived: 0,
  });

  return [
    ...defaults,
    sub(SUBCATEGORY_IDS.kopi, 'Kopi & Jajan', 'Makan', '#C25934', 'restaurant-outline'),
    sub(SUBCATEGORY_IDS.belanjaHarian, 'Belanja Harian', 'Belanja', '#B84A62', 'bag-handle-outline'),
    sub(SUBCATEGORY_IDS.ojek, 'Ojek Online', 'Transportasi', '#2B6C9E', 'car-outline'),
    sub(SUBCATEGORY_IDS.bensin, 'Bensin', 'Transportasi', '#2B6C9E', 'car-outline'),
    sub(SUBCATEGORY_IDS.listrik, 'Listrik & Internet', 'Tagihan', '#7A5499', 'receipt-outline'),
    sub(SUBCATEGORY_IDS.langganan, 'Langganan Hiburan', 'Hiburan', '#B07B18', 'film-outline'),
    {
      id: SUBCATEGORY_IDS.freelance,
      name: 'Proyek Freelance',
      type: 'income',
      icon: 'briefcase-outline',
      color: '#0F5C4D',
      parent_id: defaultCategoryId('Gaji'),
      is_archived: 0,
    },
  ];
}

function buildWallets(): Wallet[] {
  return [
    {
      id: WALLET_IDS.bca,
      name: 'BCA',
      type: 'bank',
      initial_balance: 12_500_000,
      currency: 'IDR',
      include_in_safe_to_spend: 1,
      is_archived: 0,
    },
    {
      id: WALLET_IDS.gopay,
      name: 'GoPay',
      type: 'ewallet',
      initial_balance: 650_000,
      currency: 'IDR',
      include_in_safe_to_spend: 1,
      is_archived: 0,
    },
    {
      id: WALLET_IDS.tunai,
      name: 'Tunai',
      type: 'cash',
      initial_balance: 900_000,
      currency: 'IDR',
      include_in_safe_to_spend: 1,
      is_archived: 0,
    },
    {
      id: WALLET_IDS.darurat,
      name: 'Dana Darurat',
      type: 'savings',
      initial_balance: 8_000_000,
      currency: 'IDR',
      include_in_safe_to_spend: 0,
      is_archived: 0,
    },
  ];
}

export function buildSampleDataset(now: Date = new Date()): SampleDataset {
  const categories = buildCategories();
  const wallets = buildWallets();
  const rand = mulberry32(0x4d46_6c6f);
  const randInt = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
  const pick = <T,>(items: T[]): T => items[Math.floor(rand() * items.length)];

  const transactions: Transaction[] = [];
  const nowStamp = toIsoDateTime(now);
  let txSeq = 0;

  const addTx = (
    input: Omit<Transaction, 'id' | 'tags'> & { tags?: string[] }
  ): Transaction | null => {
    // Sample data represents a ledger up to "now"; skip entries later today.
    if (input.date > nowStamp) return null;
    txSeq += 1;
    const tx: Transaction = {
      ...input,
      id: ID('30000000', txSeq),
      tags: JSON.stringify(input.tags ?? []),
    };
    transactions.push(tx);
    return tx;
  };

  const ids = {
    gaji: defaultCategoryId('Gaji'),
    bonus: defaultCategoryId('Bonus'),
    makan: defaultCategoryId('Makan'),
    transportasi: defaultCategoryId('Transportasi'),
    tagihan: defaultCategoryId('Tagihan'),
    admin: defaultCategoryId('Biaya Admin'),
    belanja: defaultCategoryId('Belanja'),
    hiburan: defaultCategoryId('Hiburan'),
  };

  for (let offset = -4; offset <= 0; offset += 1) {
    const monthStart = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const y = monthStart.getFullYear();
    const m = monthStart.getMonth();
    const lastDay = offset === 0 ? now.getDate() : new Date(y, m + 1, 0).getDate();
    const inMonth = (day: number) => day <= lastDay;
    const dayOfWeek = (day: number) => new Date(y, m, day).getDay();

    addTx({
      type: 'income',
      amount: 9_500_000,
      admin_fee: 0,
      wallet_id: WALLET_IDS.bca,
      to_wallet_id: null,
      category_id: ids.gaji,
      date: dateTime(y, m, 1, 8, 0),
      note: 'Gaji bulanan',
      tags: ['gaji'],
    });

    if (offset === -4 || offset === -2 || offset === 0) {
      if (inMonth(15)) {
        addTx({
          type: 'income',
          amount: randInt(15, 24) * 100_000,
          admin_fee: 0,
          wallet_id: WALLET_IDS.bca,
          to_wallet_id: null,
          category_id: SUBCATEGORY_IDS.freelance,
          date: dateTime(y, m, 15, 16, 30),
          note: pick(['Proyek desain logo', 'Jasa konsultasi web', 'Proyek landing page']),
          tags: ['freelance'],
        });
      }
    }

    if (inMonth(2)) {
      addTx({
        type: 'transfer',
        amount: 1_200_000,
        admin_fee: 0,
        wallet_id: WALLET_IDS.bca,
        to_wallet_id: WALLET_IDS.tunai,
        category_id: null,
        date: dateTime(y, m, 2, 7, 15),
        note: 'Tarik tunai ATM',
        tags: ['tunai'],
      });
      addTx({
        type: 'transfer',
        amount: 750_000,
        admin_fee: 2_500,
        wallet_id: WALLET_IDS.bca,
        to_wallet_id: WALLET_IDS.gopay,
        category_id: ids.admin,
        date: dateTime(y, m, 2, 7, 20),
        note: 'Top up GoPay',
        tags: ['topup'],
      });
    }

    if (inMonth(3)) {
      addTx({
        type: 'transfer',
        amount: 1_500_000,
        admin_fee: 0,
        wallet_id: WALLET_IDS.bca,
        to_wallet_id: WALLET_IDS.darurat,
        category_id: null,
        date: dateTime(y, m, 3, 9, 0),
        note: 'Sisihkan dana darurat',
        tags: ['tabungan'],
      });
    }

    if (inMonth(5)) {
      addTx({
        type: 'expense',
        amount: 465_000 + randInt(-1, 1) * 15_000,
        admin_fee: 0,
        wallet_id: WALLET_IDS.bca,
        to_wallet_id: null,
        category_id: SUBCATEGORY_IDS.listrik,
        date: dateTime(y, m, 5, 19, 10),
        note: 'Token listrik & internet rumah',
        tags: ['tagihan'],
      });
    }
    if (inMonth(7)) {
      addTx({
        type: 'expense',
        amount: 54_000,
        admin_fee: 0,
        wallet_id: WALLET_IDS.bca,
        to_wallet_id: null,
        category_id: SUBCATEGORY_IDS.langganan,
        date: dateTime(y, m, 7, 6, 45),
        note: 'Langganan Netflix',
        tags: ['hiburan', 'langganan'],
      });
    }
    if (inMonth(8)) {
      addTx({
        type: 'expense',
        amount: 150_000,
        admin_fee: 0,
        wallet_id: WALLET_IDS.bca,
        to_wallet_id: null,
        category_id: ids.tagihan,
        date: dateTime(y, m, 8, 10, 0),
        note: 'Iuran BPJS Kesehatan',
        tags: ['tagihan', 'kesehatan'],
      });
    }
    if (inMonth(10)) {
      addTx({
        type: 'expense',
        amount: 85_000,
        admin_fee: 0,
        wallet_id: WALLET_IDS.bca,
        to_wallet_id: null,
        category_id: ids.tagihan,
        date: dateTime(y, m, 10, 9, 30),
        note: 'Paket data & pulsa',
        tags: ['tagihan'],
      });
    }
    if (inMonth(18)) {
      addTx({
        type: 'expense',
        amount: 49_000,
        admin_fee: 0,
        wallet_id: WALLET_IDS.bca,
        to_wallet_id: null,
        category_id: SUBCATEGORY_IDS.langganan,
        date: dateTime(y, m, 18, 6, 45),
        note: 'Langganan Spotify',
        tags: ['hiburan', 'langganan'],
      });
    }

    for (const day of [6, 13, 20, 27]) {
      if (!inMonth(day)) continue;
      addTx({
        type: 'expense',
        amount: randInt(24, 42) * 10_000,
        admin_fee: 0,
        wallet_id: WALLET_IDS.bca,
        to_wallet_id: null,
        category_id: SUBCATEGORY_IDS.belanjaHarian,
        date: dateTime(y, m, day, 17, randInt(0, 50)),
        note: day === 27 ? 'Belanja bulanan' : 'Belanja mingguan',
        tags: ['belanja'],
      });
    }

    if (inMonth(11) && rand() < 0.75) {
      addTx({
        type: 'expense',
        amount: randInt(14, 42) * 10_000,
        admin_fee: 0,
        wallet_id: WALLET_IDS.bca,
        to_wallet_id: null,
        category_id: ids.belanja,
        date: dateTime(y, m, 11, 20, randInt(0, 50)),
        note: pick(['Baju kerja', 'Skincare', 'Sepatu lari', 'Peralatan dapur']),
        tags: ['belanja'],
      });
    }

    for (let day = 1; day <= lastDay; day += 1) {
      const dow = dayOfWeek(day);

      if (day === 1 || rand() < 0.38) {
        addTx({
          type: 'expense',
          amount: randInt(15, 38) * 1000,
          admin_fee: 0,
          wallet_id: day % 2 === 0 ? WALLET_IDS.gopay : WALLET_IDS.tunai,
          to_wallet_id: null,
          category_id: SUBCATEGORY_IDS.kopi,
          date: dateTime(y, m, day, randInt(8, 16), randInt(0, 55)),
          note: pick(['Kopi susu', 'Es kopi', 'Roti bakar', 'Jajan pasar', 'Matcha latte']),
          tags: ['kopi'],
        });
      }

      if (day === 1 || rand() < 0.68) {
        addTx({
          type: 'expense',
          amount: randInt(22, 46) * 1000,
          admin_fee: 0,
          wallet_id: rand() < 0.78 ? WALLET_IDS.tunai : WALLET_IDS.gopay,
          to_wallet_id: null,
          category_id: ids.makan,
          date: dateTime(y, m, day, 12, randInt(0, 55)),
          note: pick(['Makan siang warteg', 'Nasi padang', 'Mie ayam', 'Bakso', 'Ayam geprek']),
          tags: ['makan'],
        });
      }

      const isWeekend = dow === 0 || dow === 6;
      if (isWeekend) {
        if (rand() < 0.62) {
          addTx({
            type: 'expense',
            amount: randInt(65, 140) * 1000,
            admin_fee: 0,
            wallet_id: WALLET_IDS.bca,
            to_wallet_id: null,
            category_id: ids.makan,
            date: dateTime(y, m, day, 19, randInt(0, 55)),
            note: pick(['Makan malam keluarga', 'Bakso & es teh', 'Sate ayam', 'Resto ramen']),
            tags: ['makan'],
          });
        }
      } else if (rand() < 0.22) {
        addTx({
          type: 'expense',
          amount: randInt(28, 52) * 1000,
          admin_fee: 0,
          wallet_id: WALLET_IDS.tunai,
          to_wallet_id: null,
          category_id: ids.makan,
          date: dateTime(y, m, day, 19, randInt(0, 55)),
          note: 'Makan malam',
          tags: ['makan'],
        });
      }

      if (day === 1 || (dow >= 1 && dow <= 5 && rand() < 0.44)) {
        addTx({
          type: 'expense',
          amount: randInt(12, 28) * 1000,
          admin_fee: 0,
          wallet_id: WALLET_IDS.gopay,
          to_wallet_id: null,
          category_id: SUBCATEGORY_IDS.ojek,
          date: dateTime(y, m, day, rand() < 0.5 ? 8 : 18, randInt(0, 55)),
          note: pick(['Ojek online ke kantor', 'Gojek pulang kerja', 'Ojek ke stasiun']),
          tags: ['transport'],
        });
      }

      if (day === 4 || day === 11 || day === 18 || day === 25) {
        addTx({
          type: 'expense',
          amount: randInt(55, 80) * 1000,
          admin_fee: 0,
          wallet_id: WALLET_IDS.tunai,
          to_wallet_id: null,
          category_id: SUBCATEGORY_IDS.bensin,
          date: dateTime(y, m, day, 7, randInt(10, 50)),
          note: 'Isi bensin',
          tags: ['transport'],
        });
      }

      if (isWeekend) {
        if (rand() < 0.55) {
          addTx({
            type: 'expense',
            amount: randInt(60, 145) * 1000,
            admin_fee: 0,
            wallet_id: WALLET_IDS.bca,
            to_wallet_id: null,
            category_id: ids.hiburan,
            date: dateTime(y, m, day, 19, randInt(0, 55)),
            note: pick(['Nonton bioskop', 'Karaoke bareng teman', 'Main bowling', 'Kafe & board game']),
            tags: ['hiburan'],
          });
        }
      } else if (rand() < 0.08) {
        addTx({
          type: 'expense',
          amount: randInt(45, 95) * 1000,
          admin_fee: 0,
          wallet_id: WALLET_IDS.bca,
          to_wallet_id: null,
          category_id: ids.hiburan,
          date: dateTime(y, m, day, 21, randInt(0, 55)),
          note: pick(['Top up game', 'Beli tiket konser online']),
          tags: ['hiburan'],
        });
      }
    }
  }

  const parentOf = new Map<string, string | null>(
    categories.map((c) => [c.id, c.parent_id])
  );
  const rootOf = (categoryId: string | null): string | null => {
    if (!categoryId) return null;
    const parent = parentOf.get(categoryId);
    return parent ?? categoryId;
  };
  const spendBetween = (rootId: string, from: string, to: string): number =>
    transactions
      .filter(
        (t) =>
          t.type === 'expense' &&
          t.date >= from &&
          t.date <= to &&
          rootOf(t.category_id) === rootId
      )
      .reduce((sum, t) => sum + t.amount, 0);

  const monthKey = getMonthKey(now);
  const { start: monthStartStr, end: monthEndStr } = getMonthStartEnd(monthKey);
  const weekKey = getWeekKey(now);
  const { start: weekStartStr, end: weekEndStr } = getWeekStartEnd(weekKey);

  const makanSpent = spendBetween(ids.makan, monthStartStr, monthEndStr);
  const transportSpent = spendBetween(ids.transportasi, monthStartStr, monthEndStr);
  const belanjaSpent = spendBetween(ids.belanja, monthStartStr, monthEndStr);
  const hiburanSpent = spendBetween(ids.hiburan, monthStartStr, monthEndStr);
  const kopiWeekSpent = spendBetween(SUBCATEGORY_IDS.kopi, weekStartStr, weekEndStr);

  // Budget limits are derived from the generated spend so the demo always shows
  // one healthy budget, one nearing its limit, one over budget, and one weekly rule.
  const budgets: Budget[] = [
    {
      id: ID('40000000', 1),
      category_id: ids.makan,
      limit_amount: makanSpent > 0 ? ceilTo(makanSpent / 0.68, 1000) : 2_000_000,
      period_type: 'monthly',
      period_key: monthKey,
    },
    {
      id: ID('40000000', 2),
      category_id: ids.transportasi,
      limit_amount: transportSpent > 0 ? ceilTo(transportSpent / 0.88, 1000) : 750_000,
      period_type: 'monthly',
      period_key: monthKey,
    },
    {
      id: ID('40000000', 3),
      category_id: ids.belanja,
      limit_amount: belanjaSpent > 0 ? ceilTo(belanjaSpent / 0.56, 1000) : 1_800_000,
      period_type: 'monthly',
      period_key: monthKey,
    },
    {
      id: ID('40000000', 4),
      category_id: ids.hiburan,
      limit_amount:
        hiburanSpent > 0 ? Math.max(1000, floorTo(hiburanSpent / 1.12, 1000)) : 300_000,
      period_type: 'monthly',
      period_key: monthKey,
    },
    {
      id: ID('40000000', 5),
      category_id: SUBCATEGORY_IDS.kopi,
      limit_amount: kopiWeekSpent > 0 ? ceilTo(kopiWeekSpent / 0.72, 1000) : 150_000,
      period_type: 'weekly',
      period_key: weekKey,
    },
  ];

  const plusMonths = (months: number): string => {
    const d = new Date(now.getFullYear(), now.getMonth() + months, Math.min(now.getDate(), 28));
    return `${dateOnly(d)} 09:00:00`;
  };

  const savingsGoals: SavingsGoal[] = [
    {
      id: ID('50000000', 1),
      name: 'Dana Darurat 6 Bulan',
      target_amount: 30_000_000,
      current_amount: 12_500_000,
      target_date: plusMonths(10),
      wallet_id: WALLET_IDS.darurat,
      is_completed: 0,
    },
    {
      id: ID('50000000', 2),
      name: 'Liburan ke Yogyakarta',
      target_amount: 4_500_000,
      current_amount: 3_150_000,
      target_date: plusMonths(3),
      wallet_id: null,
      is_completed: 0,
    },
    {
      id: ID('50000000', 3),
      name: 'Beli Laptop Kerja',
      target_amount: 15_000_000,
      current_amount: 15_000_000,
      target_date: plusMonths(-1),
      wallet_id: null,
      is_completed: 1,
    },
  ];

  const today = dateOnly(now);
  const plusDays = (days: number, hour: number): string => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, 0, 0);
    return dateTime(d.getFullYear(), d.getMonth(), d.getDate(), hour, 0);
  };
  const nextMonthFirst = new Date(now.getFullYear(), now.getMonth() + 1, 1, 8, 0, 0);

  const rule = (
    n: number,
    frequency: RecurringRule['frequency'],
    nextRun: string,
    template: RecurringTemplateTx,
    isActive: 1 | 0 = 1
  ): RecurringRule => ({
    id: ID('60000000', n),
    template_tx: JSON.stringify(template),
    frequency,
    next_run_date: nextRun,
    is_active: isActive,
  });

  const recurringRules: RecurringRule[] = [
    rule(1, 'monthly', `${today} 00:05:00`, {
      type: 'expense',
      amount: 385_000,
      admin_fee: 0,
      wallet_id: WALLET_IDS.bca,
      to_wallet_id: null,
      category_id: SUBCATEGORY_IDS.listrik,
      note: 'Internet IndiHome',
      tags: ['rutin', 'tagihan'],
    }),
    rule(2, 'monthly', plusDays(5, 9), {
      type: 'expense',
      amount: 420_000,
      admin_fee: 0,
      wallet_id: WALLET_IDS.bca,
      to_wallet_id: null,
      category_id: ids.tagihan,
      note: 'Listrik PLN',
      tags: ['rutin', 'tagihan'],
    }),
    rule(3, 'monthly', plusDays(9, 7), {
      type: 'expense',
      amount: 54_000,
      admin_fee: 0,
      wallet_id: WALLET_IDS.bca,
      to_wallet_id: null,
      category_id: SUBCATEGORY_IDS.langganan,
      note: 'Langganan Netflix',
      tags: ['rutin', 'hiburan'],
    }),
    rule(4, 'monthly', dateTime(nextMonthFirst.getFullYear(), nextMonthFirst.getMonth(), 1, 8, 0), {
      type: 'income',
      amount: 9_500_000,
      admin_fee: 0,
      wallet_id: WALLET_IDS.bca,
      to_wallet_id: null,
      category_id: ids.gaji,
      note: 'Gaji Bulanan',
      tags: ['rutin', 'gaji'],
    }),
    rule(5, 'monthly', plusDays(14, 8), {
      type: 'expense',
      amount: 150_000,
      admin_fee: 0,
      wallet_id: WALLET_IDS.bca,
      to_wallet_id: null,
      category_id: ids.tagihan,
      note: 'Iuran BPJS Kesehatan',
      tags: ['rutin', 'kesehatan'],
    }, 0),
  ];

  return {
    wallets,
    categories,
    transactions,
    budgets,
    savings_goals: savingsGoals,
    recurring_rules: recurringRules,
  };
}

async function wipeFinancialTables(txn: DbConnection): Promise<void> {
  await txn.runAsync('DELETE FROM transactions');
  await txn.runAsync('DELETE FROM budgets');
  await txn.runAsync('DELETE FROM savings_goals');
  await txn.runAsync('DELETE FROM recurring_rules');
  await txn.runAsync('DELETE FROM categories');
  await txn.runAsync('DELETE FROM wallets');
}

export async function clearAllFinancialData(): Promise<void> {
  await runInTransaction(async (txn) => {
    await wipeFinancialTables(txn);
    await txn.runAsync(
      `INSERT INTO wallets (id, name, type, initial_balance, currency, include_in_safe_to_spend, is_archived)
       VALUES (?, 'Tunai', 'cash', 0, 'IDR', 1, 0)`,
      [DEFAULT_WALLET_ID]
    );
    for (const cat of DEFAULT_CATEGORIES) {
      await txn.runAsync(
        `INSERT INTO categories (id, name, type, icon, color, parent_id, is_archived)
         VALUES (?, ?, ?, ?, ?, ?, 0)`,
        [cat.id, cat.name, cat.type, cat.icon, cat.color, cat.parent_id]
      );
    }
    await txn.runAsync("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('default_wallet_id', ?)", [
      DEFAULT_WALLET_ID,
    ]);
    await txn.runAsync("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('last_backup_at', '')");
  });
}

export async function loadSampleData(
  now: Date = new Date()
): Promise<SampleSummary> {
  await getDb();
  const dataset = buildSampleDataset(now);

  await runInTransaction(async (txn) => {
    await wipeFinancialTables(txn);

    for (const w of dataset.wallets) {
      await txn.runAsync(
        `INSERT INTO wallets (id, name, type, initial_balance, currency, include_in_safe_to_spend, is_archived)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          w.id,
          w.name,
          w.type,
          w.initial_balance,
          w.currency,
          w.include_in_safe_to_spend,
          w.is_archived,
        ]
      );
    }

    const sortedCategories = [...dataset.categories].sort(
      (a, b) => (a.parent_id ? 1 : 0) - (b.parent_id ? 1 : 0)
    );
    for (const c of sortedCategories) {
      await txn.runAsync(
        `INSERT INTO categories (id, name, type, icon, color, parent_id, is_archived)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [c.id, c.name, c.type, c.icon, c.color, c.parent_id, c.is_archived]
      );
    }

    for (const t of dataset.transactions) {
      await txn.runAsync(
        `INSERT INTO transactions (id, type, amount, admin_fee, wallet_id, to_wallet_id, category_id, date, note, tags)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          t.id,
          t.type,
          t.amount,
          t.admin_fee,
          t.wallet_id,
          t.to_wallet_id,
          t.category_id,
          t.date,
          t.note,
          t.tags,
        ]
      );
    }

    for (const b of dataset.budgets) {
      await txn.runAsync(
        `INSERT INTO budgets (id, category_id, limit_amount, period_type, period_key)
         VALUES (?, ?, ?, ?, ?)`,
        [b.id, b.category_id, b.limit_amount, b.period_type, b.period_key]
      );
    }

    for (const g of dataset.savings_goals) {
      await txn.runAsync(
        `INSERT INTO savings_goals (id, name, target_amount, current_amount, target_date, wallet_id, is_completed)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [g.id, g.name, g.target_amount, g.current_amount, g.target_date, g.wallet_id, g.is_completed]
      );
    }

    for (const r of dataset.recurring_rules) {
      await txn.runAsync(
        `INSERT INTO recurring_rules (id, template_tx, frequency, next_run_date, is_active)
         VALUES (?, ?, ?, ?, ?)`,
        [r.id, r.template_tx, r.frequency, r.next_run_date, r.is_active]
      );
    }

    await txn.runAsync("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('default_wallet_id', ?)", [
      dataset.wallets[0].id,
    ]);
    await txn.runAsync("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('last_backup_at', '')");
  });

  return {
    wallets: dataset.wallets.length,
    categories: dataset.categories.length,
    transactions: dataset.transactions.length,
    budgets: dataset.budgets.length,
    savingsGoals: dataset.savings_goals.length,
    recurringRules: dataset.recurring_rules.length,
  };
}
