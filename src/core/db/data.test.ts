import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { closeDatabaseForTests, initDatabase } from './index';
import {
  archiveOrDeleteCategory,
  archiveOrDeleteWallet,
  createCategory,
  createWallet,
  exportAllTablesAsPayload,
  getBudgetsWithUsage,
  getCategoriesWithMeta,
  getMetaMap,
  getMonthlyCashflowSeries,
  getMonthlySummary,
  getRecurringRules,
  getSavingsGoals,
  getTopExpenseCategories,
  getTransactionsDetailed,
  getWalletsWithBalance,
  reconcileWalletBalance,
  saveTransaction,
  setMeta,
  updateWallet,
} from './repositories';
import { clearAllFinancialData, loadSampleData } from './sampleData';
import { getMonthKey } from '@/core/utils/format';
import {
  buildBackupExport,
  confirmImportBackup,
  previewBackupImport,
} from '@/features/backup/backupService';

const NOW = new Date(2026, 5, 10, 12, 0, 0);

beforeAll(async () => {
  await initDatabase();
});

afterAll(async () => {
  await closeDatabaseForTests();
});

describe('database bootstrap and repositories', () => {
  it('seeds the default wallet, categories, and app meta', async () => {
    const wallets = await getWalletsWithBalance(true);
    expect(wallets).toHaveLength(1);
    expect(wallets[0]).toMatchObject({ name: 'Tunai', type: 'cash', current_balance: 0 });

    const categories = await getCategoriesWithMeta(true);
    expect(categories.length).toBeGreaterThanOrEqual(9);
    expect(categories.some((c) => c.name === 'Makan' && c.type === 'expense')).toBe(true);
    expect(categories.some((c) => c.name === 'Gaji' && c.type === 'income')).toBe(true);

    const meta = await getMetaMap();
    expect(meta.last_backup_at).toBe('');
    expect(meta.biometric_enabled).toBe('0');
    expect(meta.theme_mode).toBe('light');
    expect(meta.default_wallet_id).toBeTruthy();

    await setMeta('palette_id', 'ocean');
    expect((await getMetaMap()).palette_id).toBe('ocean');
  });

  it('calculates balances across income, expense, transfer admin fee, and reconciliation', async () => {
    const bca = await createWallet({
      name: 'BCA',
      type: 'bank',
      initial_balance: 1_000_000,
      include_in_safe_to_spend: true,
    });
    const gopay = await createWallet({
      name: 'GoPay',
      type: 'ewallet',
      initial_balance: 100_000,
      include_in_safe_to_spend: true,
    });
    const categories = await getCategoriesWithMeta();
    const makan = categories.find((c) => c.name === 'Makan')!;
    const gaji = categories.find((c) => c.name === 'Gaji')!;

    let wallets = await getWalletsWithBalance();
    expect(wallets.find((w) => w.id === bca.id)?.current_balance).toBe(1_000_000);

    await saveTransaction({
      type: 'income',
      amount: 500_000,
      wallet_id: bca.id,
      category_id: gaji.id,
      date: '2026-06-01 08:00:00',
      note: 'Gaji Juni',
      tags: ['gaji'],
    });
    await saveTransaction({
      type: 'expense',
      amount: 75_000,
      wallet_id: bca.id,
      category_id: makan.id,
      date: '2026-06-02 12:00:00',
      note: 'Makan siang',
      tags: ['makan'],
    });
    await saveTransaction({
      type: 'transfer',
      amount: 200_000,
      admin_fee: 2_500,
      wallet_id: bca.id,
      to_wallet_id: gopay.id,
      date: '2026-06-03 09:00:00',
      note: 'Top up',
    });

    wallets = await getWalletsWithBalance();
    const bcaAfter = wallets.find((w) => w.id === bca.id)!;
    const gopayAfter = wallets.find((w) => w.id === gopay.id)!;
    // 1.000.000 + 500.000 - 75.000 - (200.000 + 2.500)
    expect(bcaAfter.current_balance).toBe(1_222_500);
    expect(gopayAfter.current_balance).toBe(300_000);
    expect(bcaAfter.tx_count).toBeGreaterThanOrEqual(3);

    await reconcileWalletBalance({ wallet_id: gopay.id, actual_balance: 310_000 });
    wallets = await getWalletsWithBalance();
    expect(wallets.find((w) => w.id === gopay.id)?.current_balance).toBe(310_000);
    await expect(
      reconcileWalletBalance({ wallet_id: gopay.id, actual_balance: 310_000 })
    ).rejects.toThrow(/sudah sama/i);

    await updateWallet(bca.id, {
      name: 'BCA Utama',
      type: 'bank',
      initial_balance: 1_000_000,
      include_in_safe_to_spend: false,
    });
    wallets = await getWalletsWithBalance();
    expect(wallets.find((w) => w.id === bca.id)).toMatchObject({
      name: 'BCA Utama',
      include_in_safe_to_spend: 0,
    });

    const filtered = await getTransactionsDetailed({ keyword: 'makan' });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]).toMatchObject({ type: 'expense', amount: 75_000, category_name: 'Makan' });

    const byAmount = await getTransactionsDetailed({ keyword: '75000' });
    expect(byAmount.some((t) => t.amount === 75_000)).toBe(true);
    const byDottedAmount = await getTransactionsDetailed({ keyword: '75.000' });
    expect(byDottedAmount.some((t) => t.amount === 75_000)).toBe(true);
    const byWallet = await getTransactionsDetailed({ keyword: 'gopay' });
    expect(byWallet.length).toBeGreaterThanOrEqual(1);
    const byCategory = await getTransactionsDetailed({ keyword: 'gaji' });
    expect(byCategory.some((t) => t.type === 'income')).toBe(true);
  });

  it('archives wallets and categories that are still in use, deletes unused ones', async () => {
    const extraWallet = await createWallet({
      name: 'Dompet Sementara',
      type: 'cash',
      initial_balance: 0,
      include_in_safe_to_spend: true,
    });
    expect(await archiveOrDeleteWallet(extraWallet.id)).toBe('deleted');

    const bca = (await getWalletsWithBalance()).find((w) => w.name === 'BCA Utama')!;
    expect(await archiveOrDeleteWallet(bca.id)).toBe('archived');
    expect((await getWalletsWithBalance()).some((w) => w.id === bca.id)).toBe(false);
    expect((await getWalletsWithBalance(true)).find((w) => w.id === bca.id)?.is_archived).toBe(1);

    const custom = await createCategory({
      name: 'Kopi & Minuman',
      type: 'expense',
      icon: 'cafe-outline',
      color: '#B07B18',
    });
    expect(await archiveOrDeleteCategory(custom.id)).toBe('deleted');

    const makan = (await getCategoriesWithMeta()).find((c) => c.name === 'Makan')!;
    expect(await archiveOrDeleteCategory(makan.id)).toBe('archived');
    expect((await getCategoriesWithMeta()).some((c) => c.id === makan.id)).toBe(false);
  });
});

describe('sample data and reset', () => {
  it('loads a rich deterministic sample dataset', async () => {
    const summary = await loadSampleData(NOW);
    expect(summary.wallets).toBe(4);
    expect(summary.transactions).toBeGreaterThan(80);
    expect(summary.categories).toBeGreaterThan(9);
    expect(summary.budgets).toBe(5);
    expect(summary.savingsGoals).toBe(3);
    expect(summary.recurringRules).toBe(5);

    const wallets = await getWalletsWithBalance(true);
    expect(wallets.map((w) => w.name).sort()).toEqual(
      ['BCA', 'Dana Darurat', 'GoPay', 'Tunai'].sort()
    );
    expect(wallets.some((w) => w.current_balance !== 0)).toBe(true);

    const transactions = await getTransactionsDetailed(undefined, 1000);
    expect(transactions).toHaveLength(summary.transactions);
    expect(transactions.some((t) => t.type === 'income')).toBe(true);
    expect(transactions.some((t) => t.type === 'expense')).toBe(true);
    expect(transactions.some((t) => t.type === 'transfer')).toBe(true);

    const monthly = await getMonthlySummary(getMonthKey(NOW));
    expect(monthly.income).toBeGreaterThan(0);
    expect(monthly.expense).toBeGreaterThan(0);
    expect(monthly.adminFee).toBeGreaterThan(0);
    expect(monthly.surplus).toBe(monthly.income - monthly.expense);

    const series = await getMonthlyCashflowSeries(6);
    expect(series).toHaveLength(6);
    expect(series.every((p) => p.income >= 0 && p.expense >= 0)).toBe(true);

    const top = await getTopExpenseCategories(getMonthKey(NOW));
    expect(top.length).toBeGreaterThan(0);
    expect(top[0].amount).toBeGreaterThanOrEqual(top[top.length - 1].amount);

    const budgets = (await exportAllTablesAsPayload()).budgets;
    expect(budgets).toHaveLength(5);
    expect(budgets.some((b) => b.period_type === 'weekly')).toBe(true);
    const currentBudgets = await getBudgetsWithUsage();
    expect(currentBudgets.length).toBeLessThanOrEqual(5);

    const goals = await getSavingsGoals();
    expect(goals).toHaveLength(3);

    const rules = await getRecurringRules();
    expect(rules).toHaveLength(5);
    expect(rules.some((r) => r.is_active === 0)).toBe(true);

    const meta = await getMetaMap();
    expect(meta.last_backup_at).toBe('');
    expect(wallets.some((w) => w.id === meta.default_wallet_id)).toBe(true);
  });

  it('resets to the initial seed state when clearing all data', async () => {
    await clearAllFinancialData();
    const wallets = await getWalletsWithBalance(true);
    expect(wallets).toHaveLength(1);
    expect(wallets[0]).toMatchObject({ name: 'Tunai', type: 'cash', current_balance: 0 });

    expect(await getTransactionsDetailed(undefined, 1000)).toHaveLength(0);
    expect((await exportAllTablesAsPayload()).budgets).toHaveLength(0);
    expect(await getSavingsGoals()).toHaveLength(0);
    expect(await getRecurringRules()).toHaveLength(0);
    expect(await getCategoriesWithMeta()).toHaveLength(9);
    expect((await getMetaMap()).last_backup_at).toBe('');
  });
});

describe('backup export and import', () => {
  let sampleSummary: Awaited<ReturnType<typeof loadSampleData>>;
  let backupJson: string;
  let txCount: number;

  beforeAll(async () => {
    sampleSummary = await loadSampleData(NOW);
    txCount = sampleSummary.transactions;
  });

  it('exports JSON, CSV (UTF-8 BOM), and 4-sheet XLSX in mobile format', async () => {
    const jsonFile = await buildBackupExport('json');
    expect(jsonFile.fileName).toMatch(/^cashflow_backup_\d{4}-\d{2}-\d{2}\.json$/);
    backupJson = jsonFile.data as string;
    const payload = JSON.parse(backupJson);
    expect(payload.transactions).toHaveLength(txCount);
    expect(payload.wallets).toHaveLength(4);
    expect(payload.categories.length).toBe(sampleSummary.categories);
    expect(payload.budgets).toHaveLength(5);
    expect(payload.savings_goals).toHaveLength(3);
    expect(payload.recurring_rules).toHaveLength(5);
    expect((await getMetaMap()).last_backup_at).not.toBe('');

    const csvFile = await buildBackupExport('csv');
    expect(csvFile.fileName.endsWith('.csv')).toBe(true);
    expect(csvFile.mimeType).toContain('text/csv');
    const csv = csvFile.data as string;
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const header = csv.slice(1).split(/\r?\n/)[0];
    expect(header).toBe(
      'id,tanggal,tipe,dompet_asal,dompet_tujuan,kategori,sub_kategori,nominal,biaya_admin,tag,catatan'
    );
    expect(csv.slice(1).split(/\r?\n/).filter(Boolean)).toHaveLength(txCount + 1);

    const xlsxFile = await buildBackupExport('xlsx');
    expect(xlsxFile.fileName.endsWith('.xlsx')).toBe(true);
    expect(xlsxFile.data).toBeInstanceOf(Uint8Array);
    const workbook = XLSX.read(xlsxFile.data, { type: 'array' });
    expect(workbook.SheetNames).toEqual([
      'Transaksi',
      'Ringkasan',
      'Anggaran_Target',
      'Master_Data',
    ]);
    const txRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets['Transaksi']);
    expect(txRows).toHaveLength(txCount);
    const summaryRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets['Ringkasan']
    );
    expect(summaryRows.length).toBeGreaterThan(4);
  });

  it('previews imports first, skips duplicate UUIDs, and never duplicates existing data', async () => {
    const preview = await previewBackupImport({
      name: 'backup.json',
      bytes: new TextEncoder().encode(backupJson),
    });
    expect(preview.sourceFormat).toBe('json');
    expect(preview.newTransactions).toBe(0);
    expect(preview.duplicateTransactions).toBe(txCount);
    expect(preview.newWallets).toBe(0);
    expect(preview.newCategories).toBe(0);
    expect(preview.newBudgets).toBe(0);
    expect(preview.newGoals).toBe(0);
    expect(preview.newRecurring).toBe(0);

    const result = await confirmImportBackup(preview);
    expect(result.insertedTransactions).toBe(0);
    expect(result.skippedTransactions).toBe(txCount);
    expect(await getTransactionsDetailed(undefined, 5000)).toHaveLength(txCount);

    const csvFile = await buildBackupExport('csv');
    const csvPreview = await previewBackupImport({
      name: 'backup.csv',
      bytes: new TextEncoder().encode(csvFile.data as string),
    });
    expect(csvPreview.sourceFormat).toBe('csv');
    expect(csvPreview.newTransactions).toBe(0);
    expect(csvPreview.duplicateTransactions).toBe(txCount);

    const xlsxFile = await buildBackupExport('xlsx');
    const xlsxPreview = await previewBackupImport({
      name: 'backup.xlsx',
      bytes: xlsxFile.data as Uint8Array,
    });
    expect(xlsxPreview.sourceFormat).toBe('xlsx');
    expect(xlsxPreview.newTransactions).toBe(0);
    expect(xlsxPreview.duplicateTransactions).toBe(txCount);
  });

  it('adds imported records on an empty database without overwriting seed data', async () => {
    await clearAllFinancialData();
    expect(await getTransactionsDetailed(undefined, 1000)).toHaveLength(0);

    const preview = await previewBackupImport({
      name: 'backup.json',
      bytes: new TextEncoder().encode(backupJson),
    });
    expect(preview.newTransactions).toBe(txCount);
    expect(preview.duplicateTransactions).toBe(0);
    expect(preview.newBudgets).toBe(5);
    expect(preview.newGoals).toBe(3);
    expect(preview.newRecurring).toBe(5);
    expect(preview.newWallets).toBeGreaterThan(0);
    expect(preview.newCategories).toBeGreaterThan(0);
    // Preview must not mutate the database.
    expect(await getTransactionsDetailed(undefined, 1000)).toHaveLength(0);

    const result = await confirmImportBackup(preview);
    expect(result.insertedTransactions).toBe(txCount);
    expect(result.skippedTransactions).toBe(0);
    expect(await getTransactionsDetailed(undefined, 1000)).toHaveLength(txCount);
    expect((await exportAllTablesAsPayload()).budgets).toHaveLength(5);
    expect(await getSavingsGoals()).toHaveLength(3);
    expect(await getRecurringRules()).toHaveLength(5);

    // The default Tunai wallet is reused rather than duplicated.
    const wallets = await getWalletsWithBalance(true);
    expect(wallets.filter((w) => w.name === 'Tunai')).toHaveLength(1);
    expect(wallets.length).toBe(sampleSummary.wallets);

    const secondPreview = await previewBackupImport({
      name: 'backup.json',
      bytes: new TextEncoder().encode(backupJson),
    });
    expect(secondPreview.newTransactions).toBe(0);
    expect(secondPreview.duplicateTransactions).toBe(txCount);
  });

  it('rejects PDF and unsupported formats with clear Indonesian messages', async () => {
    await expect(
      previewBackupImport({
        name: 'laporan.pdf',
        bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
      })
    ).rejects.toThrow(/Impor PDF belum didukung/);

    await expect(
      previewBackupImport({
        name: 'catatan.txt',
        bytes: new TextEncoder().encode('hello'),
      })
    ).rejects.toThrow(/Format file belum didukung/);
  });
});
