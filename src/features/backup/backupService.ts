import * as XLSX from 'xlsx';
import {
  ADMIN_FEE_CATEGORY_NAME,
  type BackupPayload,
  type Budget,
  type Category,
  type CategoryType,
  type ImportPreviewSummary,
  type RecurringFrequency,
  type RecurringRule,
  type RecurringTemplateTx,
  type SavingsGoal,
  type Transaction,
  type TransactionType,
  type Wallet,
  type WalletType,
} from '@/core/models';
import {
  exportAllTablesAsPayload,
  getBudgetsWithUsage,
  getExistingEntityIds,
  getMetaMap,
  getMonthlyCashflowSeries,
  getSavingsGoals,
  getTransactionsDetailed,
  getWalletsWithBalance,
  importBackupPayload,
  setMeta,
} from '@/core/db/repositories';
import { getDb } from '@/core/db';
import { DEFAULT_CATEGORIES, DEFAULT_WALLET_ID } from '@/core/db/seed';
import {
  getMonthKey,
  safeParseTags,
  toDateOnly,
  toIsoDateTime,
} from '@/core/utils/format';
import { generateUUID } from '@/core/utils/id';

export type BackupFormat = 'xlsx' | 'csv' | 'json';

export interface BackupFile {
  fileName: string;
  mimeType: string;
  data: string | Uint8Array;
}

export interface ImportFileInput {
  name: string;
  bytes: Uint8Array;
}

const CATEGORY_COLORS = [
  '#0F5C4D',
  '#1B5E8A',
  '#A84A2F',
  '#63408C',
  '#B84A62',
  '#B07B18',
  '#5C6B73',
];

const DEFAULT_ICON_BY_NAME = new Map(
  DEFAULT_CATEGORIES.map((c) => [c.name.toLowerCase(), c.icon])
);

const WALLET_TYPES: WalletType[] = ['cash', 'bank', 'ewallet', 'savings', 'credit', 'paylater'];
const RECURRING_FREQUENCIES: RecurringFrequency[] = ['daily', 'weekly', 'monthly', 'yearly'];

function backupFileName(ext: BackupFormat): string {
  return `cashflow_backup_${toDateOnly(new Date())}.${ext}`;
}

function mimeTypeFor(format: BackupFormat): string {
  if (format === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (format === 'csv') return 'text/csv;charset=utf-8';
  return 'application/json;charset=utf-8';
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = String(val ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const CSV_HEADERS = [
  'id',
  'tanggal',
  'tipe',
  'dompet_asal',
  'dompet_tujuan',
  'kategori',
  'sub_kategori',
  'nominal',
  'biaya_admin',
  'tag',
  'catatan',
] as const;

export const XLSX_TRANSACTION_HEADERS = [
  'id',
  'tanggal',
  'tipe',
  'dompet_asal',
  'dompet_tujuan',
  'kategori',
  'sub_kategori',
  'nominal',
  'biaya_admin',
  'tag',
  'catatan',
] as const;

export async function buildBackupExport(format: BackupFormat): Promise<BackupFile> {
  const fileName = backupFileName(format);
  let data: string | Uint8Array;

  if (format === 'json') {
    const payload = await exportAllTablesAsPayload();
    data = JSON.stringify(payload, null, 2);
  } else if (format === 'csv') {
    const txs = await getTransactionsDetailed(undefined, 10000);
    const lines = [CSV_HEADERS.join(',')];
    for (const t of txs) {
      const cat = t.parent_category_name || t.category_name || '';
      const subCat = t.parent_category_name ? t.category_name || '' : '';
      lines.push(
        [
          t.id,
          t.date,
          t.type,
          t.wallet_name,
          t.to_wallet_name || '',
          cat,
          subCat,
          t.amount,
          t.admin_fee,
          safeParseTags(t.tags).join(';'),
          t.note,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
    // UTF-8 BOM keeps Indonesian characters and Rupiah columns intact in Excel.
    data = `\uFEFF${lines.join('\r\n')}`;
  } else {
    const [txs, wallets, monthlySeries, budgets, goals, fullPayload] = await Promise.all([
      getTransactionsDetailed(undefined, 10000),
      getWalletsWithBalance(true),
      getMonthlyCashflowSeries(12),
      getBudgetsWithUsage(),
      getSavingsGoals(),
      exportAllTablesAsPayload(),
    ]);

    const wb = XLSX.utils.book_new();

    const txSheetRows = txs.map((t) => ({
      id: t.id,
      tanggal: t.date,
      tipe: t.type,
      dompet_asal: t.wallet_name,
      dompet_tujuan: t.to_wallet_name || '',
      kategori: t.parent_category_name || t.category_name || '',
      sub_kategori: t.parent_category_name ? t.category_name || '' : '',
      nominal: Number(t.amount),
      biaya_admin: Number(t.admin_fee),
      tag: safeParseTags(t.tags).join(';'),
      catatan: t.note,
    }));
    const wsTx = XLSX.utils.json_to_sheet(txSheetRows, {
      header: [...XLSX_TRANSACTION_HEADERS],
    });
    XLSX.utils.book_append_sheet(wb, wsTx, 'Transaksi');

    const summaryRows: Array<Record<string, string | number>> = monthlySeries.map((m) => ({
      bagian: 'Bulanan',
      label: m.monthKey,
      pemasukan: Number(m.income),
      pengeluaran: Number(m.expense),
      surplus_defisit: Number(m.surplus),
      saldo_akhir: '',
    }));
    for (const w of wallets) {
      summaryRows.push({
        bagian: 'Dompet',
        label: `${w.name} (${w.type})${w.is_archived ? ' [Arsip]' : ''}`,
        pemasukan: '',
        pengeluaran: '',
        surplus_defisit: '',
        saldo_akhir: Number(w.current_balance),
      });
    }
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

    const budgetGoalRows: Array<Record<string, string | number>> = budgets.map((b) => ({
      jenis: 'Anggaran',
      nama: b.category_name,
      periode: `${b.period_type} (${b.period_key})`,
      tercapai_terpakai: Number(b.spent_amount),
      target_batas: Number(b.limit_amount),
      status: b.ratio >= 1 ? 'Melebihi' : b.ratio >= 0.8 ? 'Peringatan' : 'Aman',
    }));
    for (const g of goals) {
      budgetGoalRows.push({
        jenis: 'Target Tabungan',
        nama: g.name,
        periode: g.target_date ? g.target_date.slice(0, 10) : 'Tanpa tenggat',
        tercapai_terpakai: Number(g.current_amount),
        target_batas: Number(g.target_amount),
        status: g.is_completed === 1 ? 'Tercapai' : 'Berjalan',
      });
    }
    const wsBudgetGoal = XLSX.utils.json_to_sheet(budgetGoalRows, {
      header: ['jenis', 'nama', 'periode', 'tercapai_terpakai', 'target_batas', 'status'],
    });
    XLSX.utils.book_append_sheet(wb, wsBudgetGoal, 'Anggaran_Target');

    const masterRows: Array<Record<string, string | number>> = fullPayload.wallets.map((w) => ({
      tabel: 'wallet',
      id: w.id,
      nama: w.name,
      tipe: w.type,
      saldo_awal_warna: Number(w.initial_balance),
      induk_atau_safe: w.include_in_safe_to_spend,
      arsip: w.is_archived,
    }));
    for (const c of fullPayload.categories) {
      masterRows.push({
        tabel: 'category',
        id: c.id,
        nama: c.name,
        tipe: c.type,
        saldo_awal_warna: c.color,
        induk_atau_safe: c.parent_id || '',
        arsip: c.is_archived,
      });
    }
    const wsMaster = XLSX.utils.json_to_sheet(masterRows, {
      header: ['tabel', 'id', 'nama', 'tipe', 'saldo_awal_warna', 'induk_atau_safe', 'arsip'],
    });
    XLSX.utils.book_append_sheet(wb, wsMaster, 'Master_Data');

    const written = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    data = new Uint8Array(written);
  }

  await setMeta('last_backup_at', toIsoDateTime());

  return { fileName, mimeType: mimeTypeFor(format), data };
}

// ---------------------------------------------------------------------------
// Import planning
// ---------------------------------------------------------------------------

interface ExistingState {
  ids: Awaited<ReturnType<typeof getExistingEntityIds>>;
  meta: Record<string, string>;
  walletNames: Map<string, string>;
  categoryByTypeName: Map<string, string>;
  categoryByName: Map<string, string>;
  budgetKeys: Set<string>;
  goalNames: Set<string>;
  defaultWalletId: string;
}

async function buildExistingState(): Promise<ExistingState> {
  const db = await getDb();
  const [ids, meta, wallets, categories, budgets, goals] = await Promise.all([
    getExistingEntityIds(),
    getMetaMap(),
    db.getAllAsync<{ id: string; name: string }>(
      'SELECT id, name FROM wallets ORDER BY is_archived ASC, name ASC'
    ),
    db.getAllAsync<{ id: string; name: string; type: CategoryType }>(
      'SELECT id, name, type FROM categories ORDER BY is_archived ASC, name ASC'
    ),
    db.getAllAsync<{ category_id: string; period_type: string; period_key: string }>(
      'SELECT category_id, period_type, period_key FROM budgets'
    ),
    db.getAllAsync<{ name: string }>('SELECT name FROM savings_goals'),
  ]);

  const walletNames = new Map<string, string>();
  for (const w of wallets) {
    const key = w.name.trim().toLowerCase();
    if (!walletNames.has(key)) walletNames.set(key, w.id);
  }

  const categoryByTypeName = new Map<string, string>();
  const categoryByName = new Map<string, string>();
  for (const c of categories) {
    const key = c.name.trim().toLowerCase();
    if (!categoryByTypeName.has(`${c.type}:${key}`)) categoryByTypeName.set(`${c.type}:${key}`, c.id);
    if (!categoryByName.has(key)) categoryByName.set(key, c.id);
  }

  const budgetKeys = new Set(budgets.map((b) => budgetKey(b.category_id, b.period_type, b.period_key)));
  const goalNames = new Set(goals.map((g) => g.name.trim().toLowerCase()));

  const metaDefaultWallet = meta.default_wallet_id;
  const defaultWalletId =
    metaDefaultWallet && ids.wallets.has(metaDefaultWallet)
      ? metaDefaultWallet
      : wallets[0]?.id ?? DEFAULT_WALLET_ID;

  return {
    ids,
    meta,
    walletNames,
    categoryByTypeName,
    categoryByName,
    budgetKeys,
    goalNames,
    defaultWalletId,
  };
}

function budgetKey(categoryId: string, periodType: string, periodKey: string): string {
  return `${categoryId}|${periodType}|${periodKey}`;
}

function pickCategoryColor(name: string): string {
  let sum = 0;
  for (const ch of name) sum += ch.codePointAt(0) ?? 0;
  return CATEGORY_COLORS[sum % CATEGORY_COLORS.length];
}

function inferWalletType(name: string): WalletType {
  const lower = name.toLowerCase();
  if (/(tunai|cash|dompet fisik)/.test(lower)) return 'cash';
  if (/(gopay|go-pay|ovo|dana|shopeepay|linkaja|ewallet|e-wallet)/.test(lower)) return 'ewallet';
  if (/(paylater|kredivo|akulaku|atome)/.test(lower)) return 'paylater';
  if (/(kredit|credit)/.test(lower)) return 'credit';
  if (/(tabungan|darurat|deposito|savings|investasi|reksa)/.test(lower)) return 'savings';
  return 'bank';
}

function normalizeWalletType(value: unknown): WalletType {
  const raw = String(value ?? '').trim() as WalletType;
  return WALLET_TYPES.includes(raw) ? raw : 'cash';
}

function normalizeCategoryType(value: unknown): CategoryType | null {
  const raw = String(value ?? '').trim().toLowerCase();
  return raw === 'income' || raw === 'expense' ? raw : null;
}

function normalizeTransactionType(value: unknown): TransactionType | null {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'income' || raw === 'expense' || raw === 'transfer' || raw === 'adjustment') return raw;
  if (raw === 'masuk' || raw === 'pemasukan') return 'income';
  if (raw === 'keluar' || raw === 'pengeluaran') return 'expense';
  return null;
}

function normalizeFrequency(value: unknown): RecurringFrequency | null {
  const raw = String(value ?? '').trim().toLowerCase() as RecurringFrequency;
  return RECURRING_FREQUENCIES.includes(raw) ? raw : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function cleanString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function toNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value !== 'string') return 0;
  let cleaned = value.trim().replace(/rp\.?/gi, '').replace(/\s/g, '');
  if (!cleaned) return 0;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  } else {
    cleaned = cleaned.replace(',', '.');
  }
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeTags(value: unknown): string {
  const parsed = safeParseTags(typeof value === 'string' ? value : JSON.stringify(value ?? []));
  const unique: string[] = [];
  for (const tag of parsed) {
    const cleaned = tag.trim().replace(/^#/, '');
    if (cleaned && !unique.includes(cleaned)) unique.push(cleaned);
  }
  return JSON.stringify(unique);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function normalizeDateTime(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())} ${pad2(
      value.getHours()
    )}:${pad2(value.getMinutes())}:${pad2(value.getSeconds())}`;
  }
  if (typeof value === 'number' && value > 20000) {
    try {
      const code = XLSX.SSF.parse_date_code(value);
      if (code && code.y) {
        return `${code.y}-${pad2(code.m)}-${pad2(code.d)} ${pad2(code.H)}:${pad2(code.M)}:${pad2(
          Math.floor(code.S)
        )}`;
      }
    } catch {
      return null;
    }
  }
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(raw);
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${match[1]}-${match[2]}-${match[3]} ${match[4] ?? '00'}:${match[5] ?? '00'}:${
    match[6] ?? '00'
  }`;
}

function normalizeGoalDate(value: unknown): string | null {
  const raw =
    value instanceof Date
      ? `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`
      : typeof value === 'string'
        ? value.trim()
        : '';
  if (!raw) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${match[1]}-${match[2]}-${match[3]} 09:00:00`;
}

interface PlanCounts {
  newWallets: number;
  newCategories: number;
  newTransactions: number;
  duplicateTransactions: number;
  newBudgets: number;
  newGoals: number;
  newRecurring: number;
  skippedInvalid: number;
  truncatedBudgets: number;
  truncatedGoals: number;
  warnings: string[];
}

class ImportPlanBuilder {
  readonly payload: BackupPayload = {
    version: 1,
    exported_at: toIsoDateTime(),
    wallets: [],
    categories: [],
    transactions: [],
    recurring_rules: [],
    budgets: [],
    savings_goals: [],
    app_meta: [],
  };

  readonly counts: PlanCounts = {
    newWallets: 0,
    newCategories: 0,
    newTransactions: 0,
    duplicateTransactions: 0,
    newBudgets: 0,
    newGoals: 0,
    newRecurring: 0,
    skippedInvalid: 0,
    truncatedBudgets: 0,
    truncatedGoals: 0,
    warnings: [],
  };

  readonly walletIds: Set<string>;
  readonly walletNames: Map<string, string>;
  readonly categoryIds: Set<string>;
  readonly categoryByTypeName: Map<string, string>;
  readonly categoryByName: Map<string, string>;
  readonly txIds: Set<string>;
  readonly budgetIds: Set<string>;
  readonly budgetKeys: Set<string>;
  readonly goalIds: Set<string>;
  readonly goalNames: Set<string>;
  readonly recurringIds: Set<string>;
  readonly walletAlias = new Map<string, string>();
  readonly categoryAlias = new Map<string, string>();

  constructor(readonly existing: ExistingState) {
    this.walletIds = new Set(existing.ids.wallets);
    this.walletNames = new Map(existing.walletNames);
    this.categoryIds = new Set(existing.ids.categories);
    this.categoryByTypeName = new Map(existing.categoryByTypeName);
    this.categoryByName = new Map(existing.categoryByName);
    this.txIds = new Set(existing.ids.transactions);
    this.budgetIds = new Set(existing.ids.budgets);
    this.budgetKeys = new Set(existing.budgetKeys);
    this.goalIds = new Set(existing.ids.goals);
    this.goalNames = new Set(existing.goalNames);
    this.recurringIds = new Set(existing.ids.recurring);
  }

  warn(message: string): void {
    if (this.counts.warnings.length < 24 && !this.counts.warnings.includes(message)) {
      this.counts.warnings.push(message);
    }
  }

  addWalletRecord(wallet: Wallet): void {
    this.payload.wallets.push(wallet);
    this.walletIds.add(wallet.id);
    const key = wallet.name.trim().toLowerCase();
    if (!this.walletNames.has(key)) this.walletNames.set(key, wallet.id);
    this.counts.newWallets += 1;
  }

  addCategoryRecord(category: Category): void {
    this.payload.categories.push(category);
    this.categoryIds.add(category.id);
    const lower = category.name.trim().toLowerCase();
    const typeKey = `${category.type}:${lower}`;
    if (!this.categoryByTypeName.has(typeKey)) this.categoryByTypeName.set(typeKey, category.id);
    if (!this.categoryByName.has(lower)) this.categoryByName.set(lower, category.id);
    this.counts.newCategories += 1;
  }

  findCategory(nameLower: string, type: CategoryType): string | null {
    return (
      this.categoryByTypeName.get(`${type}:${nameLower}`) ??
      this.categoryByName.get(nameLower) ??
      null
    );
  }

  resolveWalletRef(rawId: unknown): string | null {
    const id = cleanString(rawId);
    if (!id) return null;
    if (this.walletIds.has(id)) return id;
    return this.walletAlias.get(id) ?? null;
  }

  resolveCategoryRef(rawId: unknown): string | null {
    const id = cleanString(rawId);
    if (!id) return null;
    if (this.categoryIds.has(id)) return id;
    return this.categoryAlias.get(id) ?? null;
  }

  ensureWalletByName(rawName: string, typeOverride?: WalletType): string {
    const name = rawName.trim().replace(/\s+/g, ' ');
    if (!name) return this.existing.defaultWalletId;
    const lower = name.toLowerCase();
    const found = this.walletNames.get(lower);
    if (found) return found;

    const wallet: Wallet = {
      id: generateUUID(),
      name,
      type: typeOverride ?? inferWalletType(name),
      initial_balance: 0,
      currency: 'IDR',
      include_in_safe_to_spend: 1,
      is_archived: 0,
    };
    this.addWalletRecord(wallet);
    return wallet.id;
  }

  ensureCategoryByName(rawName: string, type: CategoryType, parentId: string | null): string | null {
    const name = rawName.trim().replace(/\s+/g, ' ');
    if (!name) return null;
    const lower = name.toLowerCase();
    const found = this.findCategory(lower, type);
    if (found) return found;

    const category: Category = {
      id: generateUUID(),
      name,
      type,
      icon: DEFAULT_ICON_BY_NAME.get(lower) ?? (type === 'income' ? 'cash-outline' : 'pricetag-outline'),
      color: pickCategoryColor(name),
      parent_id: parentId,
      is_archived: 0,
    };
    this.addCategoryRecord(category);
    return category.id;
  }

  addTransactionRecord(tx: Transaction): void {
    this.payload.transactions.push(tx);
    this.txIds.add(tx.id);
    this.counts.newTransactions += 1;
  }

  addBudgetRecord(budget: Budget): void {
    this.payload.budgets.push(budget);
    this.budgetIds.add(budget.id);
    this.budgetKeys.add(budgetKey(budget.category_id, budget.period_type, budget.period_key));
    this.counts.newBudgets += 1;
  }

  addGoalRecord(goal: SavingsGoal): void {
    this.payload.savings_goals.push(goal);
    this.goalIds.add(goal.id);
    this.goalNames.add(goal.name.trim().toLowerCase());
    this.counts.newGoals += 1;
  }

  addRecurringRecord(rule: RecurringRule): void {
    this.payload.recurring_rules.push(rule);
    this.recurringIds.add(rule.id);
    this.counts.newRecurring += 1;
  }
}

function buildSummary(
  sourceFormat: ImportPreviewSummary['sourceFormat'],
  fileName: string,
  builder: ImportPlanBuilder
): ImportPreviewSummary {
  const c = builder.counts;
  return {
    sourceFormat,
    fileName,
    payload: builder.payload,
    newWallets: c.newWallets,
    newCategories: c.newCategories,
    newTransactions: c.newTransactions,
    duplicateTransactions: c.duplicateTransactions,
    newBudgets: c.newBudgets,
    newGoals: c.newGoals,
    newRecurring: c.newRecurring,
    skippedInvalid: c.skippedInvalid,
    truncatedBudgets: c.truncatedBudgets,
    truncatedGoals: c.truncatedGoals,
    warnings: c.warnings.slice(0, 12),
  };
}

function planJsonImport(raw: Record<string, unknown>, builder: ImportPlanBuilder): void {
  // Wallets first so transactions and recurring templates can resolve their ids.
  for (const item of asArray(raw.wallets)) {
    const w = asRecord(item);
    const id = cleanString(w?.id);
    const name = cleanString(w?.name);
    if (!w || !id || !name) {
      if (item !== null && item !== undefined) builder.counts.skippedInvalid += 1;
      continue;
    }
    if (builder.walletIds.has(id)) continue;
    const existingByName = builder.walletNames.get(name.toLowerCase());
    if (existingByName) {
      builder.walletAlias.set(id, existingByName);
      continue;
    }
    builder.addWalletRecord({
      id,
      name,
      type: normalizeWalletType(w.type),
      initial_balance: Math.round(toNumber(w.initial_balance)),
      currency: cleanString(w.currency) || 'IDR',
      include_in_safe_to_spend: toNumber(w.include_in_safe_to_spend) ? 1 : 0,
      is_archived: toNumber(w.is_archived) ? 1 : 0,
    });
  }

  // Categories: parents must be inserted before children for the foreign key.
  type RawCategory = { id: string; name: string; type: CategoryType; rec: Record<string, unknown> };
  const pendingCategories: RawCategory[] = [];
  const incomingCategoryIds = new Set<string>();
  for (const item of asArray(raw.categories)) {
    const rec = asRecord(item);
    const id = cleanString(rec?.id);
    const name = cleanString(rec?.name);
    const type = normalizeCategoryType(rec?.type);
    if (!rec || !id || !name || !type) {
      if (item !== null && item !== undefined) builder.counts.skippedInvalid += 1;
      continue;
    }
    incomingCategoryIds.add(id);
    pendingCategories.push({ id, name, type, rec });
  }

  let guard = pendingCategories.length + 1;
  while (pendingCategories.length > 0 && guard > 0) {
    guard -= 1;
    let progressed = false;
    for (let i = 0; i < pendingCategories.length; ) {
      const entry = pendingCategories[i];
      const rawParent = cleanString(entry.rec.parent_id);
      if (rawParent && incomingCategoryIds.has(rawParent) && !builder.categoryIds.has(rawParent) && !builder.categoryAlias.has(rawParent)) {
        i += 1;
        continue;
      }

      pendingCategories.splice(i, 1);
      progressed = true;

      if (builder.categoryIds.has(entry.id)) continue;
      const existing = builder.findCategory(entry.name.toLowerCase(), entry.type);
      if (existing) {
        builder.categoryAlias.set(entry.id, existing);
        continue;
      }

      let parentId: string | null = null;
      if (rawParent) {
        if (builder.categoryIds.has(rawParent)) parentId = rawParent;
        else if (builder.categoryAlias.has(rawParent)) parentId = builder.categoryAlias.get(rawParent) ?? null;
      }
      builder.addCategoryRecord({
        id: entry.id,
        name: entry.name,
        type: entry.type,
        icon: cleanString(entry.rec.icon) || (entry.type === 'income' ? 'cash-outline' : 'pricetag-outline'),
        color: cleanString(entry.rec.color) || '#52605B',
        parent_id: parentId === entry.id ? null : parentId,
        is_archived: toNumber(entry.rec.is_archived) ? 1 : 0,
      });
    }
    if (!progressed) break;
  }
  // Any leftover entries are part of a parent cycle; import them as root categories.
  for (const entry of pendingCategories) {
    if (builder.categoryIds.has(entry.id)) continue;
    builder.addCategoryRecord({
      id: entry.id,
      name: entry.name,
      type: entry.type,
      icon: cleanString(entry.rec.icon) || (entry.type === 'income' ? 'cash-outline' : 'pricetag-outline'),
      color: cleanString(entry.rec.color) || '#52605B',
      parent_id: null,
      is_archived: toNumber(entry.rec.is_archived) ? 1 : 0,
    });
  }

  let invalidTransactions = 0;
  for (const item of asArray(raw.transactions)) {
    const rec = asRecord(item);
    if (!rec) {
      invalidTransactions += 1;
      continue;
    }
    const id = cleanString(rec.id) || generateUUID();
    if (builder.txIds.has(id)) {
      builder.counts.duplicateTransactions += 1;
      continue;
    }

    const type = normalizeTransactionType(rec.type);
    const rawAmount = toNumber(rec.amount);
    const amount = Math.round(rawAmount);
    const adminFee = type === 'transfer' ? Math.max(0, Math.round(toNumber(rec.admin_fee))) : 0;
    const walletId = builder.resolveWalletRef(rec.wallet_id);
    const toWalletId = type === 'transfer' ? builder.resolveWalletRef(rec.to_wallet_id) : null;
    const rawDate = rec.date === undefined || rec.date === null || rec.date === '' ? toIsoDateTime() : normalizeDateTime(rec.date);

    const validAmount = type === 'adjustment' ? amount !== 0 : amount > 0;
    const validTransfer =
      type !== 'transfer' || (Boolean(toWalletId) && toWalletId !== walletId);
    if (!type || !validAmount || !walletId || !validTransfer || !rawDate) {
      invalidTransactions += 1;
      continue;
    }

    builder.addTransactionRecord({
      id,
      type,
      amount,
      admin_fee: adminFee,
      wallet_id: walletId,
      to_wallet_id: adminFee >= 0 && type === 'transfer' ? toWalletId : toWalletId,
      category_id:
        type === 'income' || type === 'expense' || type === 'transfer'
          ? builder.resolveCategoryRef(rec.category_id)
          : null,
      date: rawDate,
      note: typeof rec.note === 'string' ? rec.note : '',
      tags: normalizeTags(rec.tags),
    });
  }
  if (invalidTransactions > 0) {
    builder.counts.skippedInvalid += invalidTransactions;
    builder.warn(`${invalidTransactions} transaksi tidak valid dilewati (nominal, dompet, atau tanggal tidak lengkap).`);
  }

  let invalidBudgets = 0;
  for (const item of asArray(raw.budgets)) {
    const rec = asRecord(item);
    if (!rec) {
      invalidBudgets += 1;
      continue;
    }
    const id = cleanString(rec.id) || generateUUID();
    const categoryId = builder.resolveCategoryRef(rec.category_id);
    const limit = Math.round(toNumber(rec.limit_amount));
    const periodType =
      rec.period_type === 'weekly' || rec.period_type === 'monthly' ? rec.period_type : null;
    const periodKey = cleanString(rec.period_key);
    if (!categoryId || limit <= 0 || !periodType || !periodKey) {
      invalidBudgets += 1;
      continue;
    }
    if (builder.budgetIds.has(id)) continue;
    const key = budgetKey(categoryId, periodType, periodKey);
    if (builder.budgetKeys.has(key)) {
      builder.warn('Anggaran dengan kategori dan periode yang sudah ada dilewati.');
      continue;
    }
    builder.addBudgetRecord({
      id,
      category_id: categoryId,
      limit_amount: limit,
      period_type: periodType,
      period_key: periodKey,
    });
  }
  if (invalidBudgets > 0) {
    builder.counts.skippedInvalid += invalidBudgets;
    builder.warn(`${invalidBudgets} anggaran tidak valid dilewati.`);
  }

  let invalidGoals = 0;
  for (const item of asArray(raw.savings_goals)) {
    const rec = asRecord(item);
    if (!rec) {
      invalidGoals += 1;
      continue;
    }
    const id = cleanString(rec.id) || generateUUID();
    const name = cleanString(rec.name);
    const target = Math.round(toNumber(rec.target_amount));
    const current = Math.max(0, Math.round(toNumber(rec.current_amount)));
    if (!name || target <= 0) {
      invalidGoals += 1;
      continue;
    }
    if (builder.goalIds.has(id)) continue;
    if (builder.goalNames.has(name.toLowerCase())) {
      builder.warn(`Target tabungan "${name}" sudah ada dan dilewati.`);
      continue;
    }
    builder.addGoalRecord({
      id,
      name,
      target_amount: target,
      current_amount: current,
      target_date: normalizeGoalDate(rec.target_date),
      wallet_id: rec.wallet_id ? builder.resolveWalletRef(rec.wallet_id) : null,
      is_completed: current >= target ? 1 : 0,
    });
  }
  if (invalidGoals > 0) {
    builder.counts.skippedInvalid += invalidGoals;
    builder.warn(`${invalidGoals} target tabungan tidak valid dilewati.`);
  }

  let invalidRecurring = 0;
  for (const item of asArray(raw.recurring_rules)) {
    const rec = asRecord(item);
    if (!rec) {
      invalidRecurring += 1;
      continue;
    }
    const id = cleanString(rec.id) || generateUUID();
    if (builder.recurringIds.has(id)) continue;

    let templateRaw: unknown = rec.template_tx;
    if (typeof templateRaw === 'string') {
      try {
        templateRaw = JSON.parse(templateRaw);
      } catch {
        templateRaw = null;
      }
    }
    const tpl = asRecord(templateRaw);
    const frequency = normalizeFrequency(rec.frequency);
    const nextRun = normalizeDateTime(rec.next_run_date) ?? normalizeGoalDate(rec.next_run_date);
    if (!tpl || !frequency || !nextRun) {
      invalidRecurring += 1;
      continue;
    }
    const tplType = normalizeTransactionType(tpl.type);
    const tplAmount = Math.round(toNumber(tpl.amount));
    const tplWallet = builder.resolveWalletRef(tpl.wallet_id);
    const tplToWallet = tplType === 'transfer' ? builder.resolveWalletRef(tpl.to_wallet_id) : null;
    if (
      !tplType ||
      tplType === 'adjustment' ||
      tplAmount <= 0 ||
      !tplWallet ||
      (tplType === 'transfer' && (!tplToWallet || tplToWallet === tplWallet))
    ) {
      invalidRecurring += 1;
      continue;
    }
    const tplTags = safeParseTags(typeof tpl.tags === 'string' ? tpl.tags : JSON.stringify(tpl.tags ?? []));
    const template: RecurringTemplateTx = {
      type: tplType,
      amount: tplAmount,
      admin_fee: tplType === 'transfer' ? Math.max(0, Math.round(toNumber(tpl.admin_fee))) : 0,
      wallet_id: tplWallet,
      to_wallet_id: tplToWallet,
      category_id:
        tplType === 'transfer' ? null : builder.resolveCategoryRef(tpl.category_id),
      note: typeof tpl.note === 'string' ? tpl.note : '',
      tags: tplTags,
    };
    builder.addRecurringRecord({
      id,
      template_tx: JSON.stringify(template),
      frequency,
      next_run_date: nextRun,
      is_active: toNumber(rec.is_active) ? 1 : 0,
    });
  }
  if (invalidRecurring > 0) {
    builder.counts.skippedInvalid += invalidRecurring;
    builder.warn(`${invalidRecurring} jadwal rutin tidak valid dilewati.`);
  }
}

function planMasterData(wb: XLSX.WorkBook, builder: ImportPlanBuilder): void {
  if (!wb.SheetNames.includes('Master_Data')) return;
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['Master_Data'], {
    defval: '',
  });

  for (const row of rows) {
    if (String(row.tabel || '').trim().toLowerCase() !== 'wallet') continue;
    const name = cleanString(row.nama);
    if (!name) continue;
    const originalId = cleanString(row.id);
    const lowerName = name.toLowerCase();
    const existingByName = builder.walletNames.get(lowerName);
    if (existingByName) {
      if (originalId) builder.walletAlias.set(originalId, existingByName);
      continue;
    }
    const id = originalId && !builder.walletIds.has(originalId) ? originalId : generateUUID();
    builder.addWalletRecord({
      id,
      name,
      type: normalizeWalletType(row.tipe),
      initial_balance: Math.round(toNumber(row.saldo_awal_warna)),
      currency: 'IDR',
      include_in_safe_to_spend: toNumber(row.induk_atau_safe) ? 1 : 0,
      is_archived: toNumber(row.arsip) ? 1 : 0,
    });
    if (originalId) builder.walletAlias.set(originalId, id);
  }

  const categoryRows = rows.filter(
    (row) => String(row.tabel || '').trim().toLowerCase() === 'category' && cleanString(row.nama)
  );
  const ordered = [...categoryRows].sort(
    (a, b) => (cleanString(a.induk_atau_safe) ? 1 : 0) - (cleanString(b.induk_atau_safe) ? 1 : 0)
  );

  for (const row of ordered) {
    const name = cleanString(row.nama);
    const type = normalizeCategoryType(row.tipe) ?? 'expense';
    const originalId = cleanString(row.id);
    const lowerName = name.toLowerCase();
    const existingCategory = builder.findCategory(lowerName, type);
    if (existingCategory) {
      if (originalId) builder.categoryAlias.set(originalId, existingCategory);
      continue;
    }
    if (originalId && builder.categoryIds.has(originalId)) continue;

    const rawParent = cleanString(row.induk_atau_safe);
    let parentId: string | null = null;
    if (rawParent) {
      if (builder.categoryIds.has(rawParent)) parentId = rawParent;
      else if (builder.categoryAlias.has(rawParent)) parentId = builder.categoryAlias.get(rawParent) ?? null;
    }
    if (parentId === originalId) parentId = null;

    const id = originalId && !builder.walletIds.has(originalId) && !builder.categoryIds.has(originalId)
      ? originalId
      : generateUUID();
    const color = cleanString(row.saldo_awal_warna);
    builder.addCategoryRecord({
      id,
      name,
      type,
      icon: DEFAULT_ICON_BY_NAME.get(lowerName) ?? (type === 'income' ? 'cash-outline' : 'pricetag-outline'),
      color: /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : pickCategoryColor(name),
      parent_id: parentId,
      is_archived: toNumber(row.arsip) ? 1 : 0,
    });
    if (originalId) builder.categoryAlias.set(originalId, id);
  }
}

function planTransactionRows(
  rows: Array<Record<string, unknown>>,
  builder: ImportPlanBuilder
): void {
  let invalidRows = 0;
  let fallbackWalletRows = 0;

  for (const row of rows) {
    const nominalRaw = row.nominal;
    if (nominalRaw === undefined || nominalRaw === null || String(nominalRaw).trim() === '') continue;

    const id = cleanString(row.id) || generateUUID();
    if (builder.txIds.has(id)) {
      builder.counts.duplicateTransactions += 1;
      continue;
    }

    const type = normalizeTransactionType(row.tipe) ?? 'expense';
    const amount = Math.round(toNumber(nominalRaw));
    const adminFee = type === 'transfer' ? Math.max(0, Math.round(toNumber(row.biaya_admin))) : 0;
    const date = normalizeDateTime(row.tanggal) ?? toIsoDateTime();

    const validAmount = type === 'adjustment' ? amount !== 0 : amount > 0;
    if (!validAmount) {
      invalidRows += 1;
      continue;
    }

    const walletName = cleanString(row.dompet_asal);
    let walletId: string;
    if (!walletName) {
      walletId = builder.existing.defaultWalletId;
      fallbackWalletRows += 1;
    } else {
      const known = builder.walletNames.get(walletName.toLowerCase());
      const existedBefore = known !== undefined;
      walletId = builder.ensureWalletByName(walletName);
      if (existedBefore) fallbackWalletRows += 0;
    }

    let toWalletId: string | null = null;
    if (type === 'transfer') {
      const targetName = cleanString(row.dompet_tujuan);
      if (!targetName) {
        invalidRows += 1;
        continue;
      }
      toWalletId = builder.ensureWalletByName(targetName);
      if (toWalletId === walletId) {
        invalidRows += 1;
        continue;
      }
    }

    let categoryId: string | null = null;
    if (type === 'income' || type === 'expense') {
      const parentName = cleanString(row.kategori);
      const childName = cleanString(row.sub_kategori);
      if (childName) {
        const parentId = parentName ? builder.ensureCategoryByName(parentName, type, null) : null;
        categoryId = builder.ensureCategoryByName(childName, type, parentId);
      } else if (parentName) {
        categoryId = builder.ensureCategoryByName(parentName, type, null);
      }
    } else if (type === 'transfer' && adminFee > 0) {
      const existingAdmin = builder.findCategory(ADMIN_FEE_CATEGORY_NAME.toLowerCase(), 'expense');
      categoryId = existingAdmin ?? builder.ensureCategoryByName(ADMIN_FEE_CATEGORY_NAME, 'expense', null);
    }

    const tags = String(row.tag ?? '')
      .split(';')
      .map((s) => s.trim().replace(/^#/, ''))
      .filter(Boolean);

    builder.addTransactionRecord({
      id,
      type,
      amount,
      admin_fee: adminFee,
      wallet_id: walletId,
      to_wallet_id: type === 'transfer' ? toWalletId : null,
      category_id: categoryId,
      date,
      note: typeof row.catatan === 'string' ? row.catatan : String(row.catatan ?? ''),
      tags: normalizeTags(tags),
    });
  }

  if (invalidRows > 0) {
    builder.counts.skippedInvalid += invalidRows;
    builder.warn(`${invalidRows} baris transaksi dilewati karena nominal atau dompet tidak valid.`);
  }
  if (fallbackWalletRows > 0) {
    builder.warn(`${fallbackWalletRows} transaksi tanpa nama dompet dicatat ke dompet utama.`);
  }
}

function planAnggaranTargetSheet(wb: XLSX.WorkBook, builder: ImportPlanBuilder): void {
  if (!wb.SheetNames.includes('Anggaran_Target')) return;
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['Anggaran_Target'], {
    defval: '',
  });

  for (const row of rows) {
    const jenis = String(row.jenis ?? '').trim().toLowerCase();
    const nama = cleanString(row.nama);
    if (!nama) continue;

    if (jenis.includes('anggaran')) {
      const limit = Math.round(toNumber(row.target_batas));
      const existingCategory = builder.findCategory(nama.toLowerCase(), 'expense');
      if (limit <= 0 || !existingCategory) {
        builder.counts.truncatedBudgets += 1;
        builder.warn(
          `Anggaran "${nama}" dilewati: ${!existingCategory ? 'kategori tidak ditemukan' : 'batas nominal tidak valid'}.`
        );
        continue;
      }
      const periodRaw = cleanString(row.periode);
      const match = /^(monthly|weekly)\s*\(\s*([^)]+?)\s*\)$/i.exec(periodRaw);
      const periodType = match && match[1].toLowerCase() === 'weekly' ? 'weekly' : 'monthly';
      const periodKey = match && match[2] ? match[2] : getMonthKey();
      const key = budgetKey(existingCategory, periodType, periodKey);
      if (builder.budgetKeys.has(key)) {
        builder.counts.truncatedBudgets += 1;
        builder.warn(`Anggaran "${nama}" (${periodKey}) sudah ada, dilewati.`);
        continue;
      }
      builder.addBudgetRecord({
        id: generateUUID(),
        category_id: existingCategory,
        limit_amount: limit,
        period_type: periodType,
        period_key: periodKey,
      });
      continue;
    }

    if (jenis.includes('target')) {
      const target = Math.round(toNumber(row.target_batas));
      const current = Math.max(0, Math.round(toNumber(row.tercapai_terpakai)));
      if (target <= 0) {
        builder.counts.truncatedGoals += 1;
        builder.warn(`Target tabungan "${nama}" dilewati: nominal target tidak valid.`);
        continue;
      }
      if (builder.goalNames.has(nama.toLowerCase())) {
        builder.counts.truncatedGoals += 1;
        builder.warn(`Target tabungan "${nama}" sudah ada, dilewati.`);
        continue;
      }
      const periodRaw = cleanString(row.periode);
      builder.addGoalRecord({
        id: generateUUID(),
        name: nama,
        target_amount: target,
        current_amount: current,
        target_date: normalizeGoalDate(periodRaw),
        wallet_id: null,
        is_completed: current >= target ? 1 : 0,
      });
    }
  }
}

function planWorkbookImport(wb: XLSX.WorkBook, sourceFormat: 'xlsx' | 'csv', builder: ImportPlanBuilder): void {
  if (wb.SheetNames.length === 0) {
    throw new Error('File tidak berisi sheet yang bisa dibaca.');
  }
  const txSheetName = wb.SheetNames.includes('Transaksi') ? 'Transaksi' : wb.SheetNames[0];
  const txSheet = wb.Sheets[txSheetName];
  const headerRows = XLSX.utils.sheet_to_json<unknown[]>(txSheet, { header: 1 });
  const header = (headerRows[0] ?? []).map((cell) => String(cell ?? '').trim().toLowerCase());
  if (!header.includes('nominal')) {
    throw new Error(
      'Kolom transaksi tidak dikenali. Gunakan file ekspor MoneyFlow (.xlsx/.csv) dengan header "nominal".'
    );
  }

  planMasterData(wb, builder);
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(txSheet, { defval: '' });
  planTransactionRows(rows, builder);

  if (sourceFormat === 'xlsx') {
    planAnggaranTargetSheet(wb, builder);
  }
}

function readJsonPayload(bytes: Uint8Array): Record<string, unknown> {
  let text = new TextDecoder('utf-8').decode(bytes);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('File JSON tidak bisa dibaca. Pastikan file berasal dari ekspor MoneyFlow.');
  }
  const rec = asRecord(parsed);
  if (!rec || !Array.isArray(rec.transactions)) {
    throw new Error('Format file JSON tidak valid: daftar transaksi tidak ditemukan.');
  }
  return rec;
}

export async function previewBackupImport(input: ImportFileInput): Promise<ImportPreviewSummary> {
  const nameLower = input.name.toLowerCase();
  const existing = await buildExistingState();
  const builder = new ImportPlanBuilder(existing);

  if (nameLower.endsWith('.json')) {
    const raw = readJsonPayload(input.bytes);
    planJsonImport(raw, builder);
    return buildSummary('json', input.name, builder);
  }

  if (nameLower.endsWith('.csv')) {
    const text = new TextDecoder('utf-8').decode(input.bytes).replace(/^\uFEFF/, '');
    const wb = XLSX.read(text, { type: 'string' });
    planWorkbookImport(wb, 'csv', builder);
    return buildSummary('csv', input.name, builder);
  }

  if (nameLower.endsWith('.xlsx') || nameLower.endsWith('.xls')) {
    let wb: XLSX.WorkBook;
    try {
      wb = XLSX.read(input.bytes, { type: 'array' });
    } catch {
      throw new Error('File spreadsheet rusak atau tidak bisa dibaca.');
    }
    planWorkbookImport(wb, 'xlsx', builder);
    return buildSummary('xlsx', input.name, builder);
  }

  if (nameLower.endsWith('.pdf')) {
    throw new Error('Impor PDF belum didukung. Gunakan file .xlsx, .csv, atau .json dari MoneyFlow.');
  }
  throw new Error('Format file belum didukung. Gunakan .xlsx, .csv, atau .json.');
}

export async function confirmImportBackup(summary: ImportPreviewSummary): Promise<{
  insertedTransactions: number;
  skippedTransactions: number;
}> {
  try {
    const result = await importBackupPayload(summary.payload);
    return {
      insertedTransactions: result.insertedTransactions,
      skippedTransactions: result.skippedTransactions + (summary.duplicateTransactions ?? 0),
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'kesalahan tidak dikenal';
    throw new Error(`Impor dibatalkan dan tidak ada data yang diubah (${detail}).`);
  }
}
