import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  CloudOff,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CategoryWithMeta,
  SafeToSpendResult,
  TransactionDetailed,
  TransactionFilter,
  WalletWithBalance,
} from '@/core/models';
import {
  daysSince,
  formatDateHeader,
  formatRupiah,
  getMonthKey,
  getMonthLabel,
  safeParseTags,
} from '@/core/utils/format';
import { DynamicIcon } from '@/ui/Icon';
import {
  Card,
  EmptyState,
  FadeIn,
  IconButton,
  RollingCurrency,
  ScreenHeader,
  cx,
} from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { TransactionFilterSheet } from './TransactionFilterSheet';

interface HomeScreenProps {
  wallets: WalletWithBalance[];
  categories: CategoryWithMeta[];
  transactions: TransactionDetailed[];
  monthlyIncome: number;
  monthlyExpense: number;
  safeToSpend: SafeToSpendResult;
  lastBackupAt: string;
  filter: TransactionFilter;
  onChangeFilter: (next: TransactionFilter) => void;
  onEditTransaction: (tx: TransactionDetailed) => void;
  onOpenQuickAdd: () => void;
  onGoToBackup: () => void;
  refreshing: boolean;
  onRefresh: () => void;
}

interface SectionGroup {
  dateKey: string;
  title: string;
  data: TransactionDetailed[];
}

export const HomeScreen = React.memo(function HomeScreen({
  wallets,
  categories,
  transactions,
  monthlyIncome,
  monthlyExpense,
  safeToSpend,
  lastBackupAt,
  filter,
  onChangeFilter,
  onEditTransaction,
  onOpenQuickAdd,
  onGoToBackup,
  refreshing,
  onRefresh,
}: HomeScreenProps) {
  const { theme, openSettings } = useTheme();
  const [filterVisible, setFilterVisible] = useState(false);

  const netBalance = useMemo(
    () => wallets.filter((w) => w.is_archived === 0).reduce((s, w) => s + w.current_balance, 0),
    [wallets]
  );

  const backupDays = useMemo(() => daysSince(lastBackupAt), [lastBackupAt]);
  const showBackupReminder = backupDays === null || backupDays > 30;

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filter.type && filter.type !== 'all') count += 1;
    if (filter.walletId) count += 1;
    if (filter.categoryId) count += 1;
    if (filter.exactAmount) count += 1;
    if (filter.minAmount) count += 1;
    if (filter.maxAmount) count += 1;
    if (filter.dateFrom) count += 1;
    if (filter.dateTo) count += 1;
    return count;
  }, [filter]);

  const hasKeyword = Boolean(filter.keyword && filter.keyword.trim());
  const hasAnyQuery = activeFilterCount > 0 || hasKeyword;

  const sections = useMemo<SectionGroup[]>(() => {
    const grouped = new Map<string, TransactionDetailed[]>();
    for (const tx of transactions) {
      const dateKey = tx.date.slice(0, 10);
      const list = grouped.get(dateKey);
      if (list) list.push(tx);
      else grouped.set(dateKey, [tx]);
    }
    return Array.from(grouped.entries()).map(([dateKey, data]) => ({
      dateKey,
      title: formatDateHeader(dateKey),
      data,
    }));
  }, [transactions]);

  const currentMonthLabel = getMonthLabel(getMonthKey());

  return (
    <div className="screen screen-home">
      <ScreenHeader
        title="MoneyFlow"
        subtitle={`Ringkasan ${currentMonthLabel}`}
        actions={
          <>
            <IconButton
              label="Buka pengaturan"
              bordered
              onClick={openSettings}
              className="mobile-settings-btn"
            >
              <Settings size={17} aria-hidden="true" />
            </IconButton>
            <IconButton
              label="Muat ulang data"
              bordered
              disabled={refreshing}
              onClick={onRefresh}
            >
              <RefreshCw size={17} className={refreshing ? 'spin' : undefined} aria-hidden="true" />
            </IconButton>
          </>
        }
      />

      <div className="home-top-grid">
        <FadeIn delay={0}>
          <Card className="hero-card">
            <div>
              <p className="hero-label">Total Saldo Bersih</p>
              <RollingCurrency value={netBalance} className="hero-amount" />
            </div>
            <div>
              <div className="hero-divider" />
              <div className="hero-sub-row">
                <div className="hero-stat">
                  <p className="hero-stat-label">Masuk</p>
                  <RollingCurrency value={monthlyIncome} className="hero-stat-val" />
                </div>
                <div className="hero-stat hero-stat-right">
                  <p className="hero-stat-label">Keluar</p>
                  <RollingCurrency value={monthlyExpense} className="hero-stat-val" />
                </div>
              </div>
            </div>
          </Card>
        </FadeIn>

        <FadeIn delay={60}>
          <Card className={cx('safe-card', safeToSpend.isDeficit && 'is-deficit')}>
            <div>
              <div className="safe-top-row">
                <div className="safe-left">
                  <p className="safe-label">Safe-to-Spend Harian</p>
                  <RollingCurrency
                    value={safeToSpend.dailyAmount}
                    className="safe-value"
                  />
                </div>
                <span className="safe-status">
                  {safeToSpend.isDeficit ? 'Defisit' : `${safeToSpend.remainingDays} hari`}
                </span>
              </div>
              <p className="safe-note">
                {safeToSpend.isDeficit
                  ? `Defisit ${formatRupiah(safeToSpend.deficitAmount)} setelah tagihan rutin & target bulan ini.`
                  : `Sisa ${formatRupiah(safeToSpend.rawAvailable)} setelah tagihan & target bulan ini.`}
              </p>
            </div>
            <dl className="safe-breakdown">
              <div>
                <dt>Saldo likuid</dt>
                <dd>{formatRupiah(safeToSpend.eligibleBalance)}</dd>
              </div>
              <div>
                <dt>Tagihan rutin</dt>
                <dd>{formatRupiah(safeToSpend.remainingRecurringThisMonth)}</dd>
              </div>
              <div>
                <dt>Target bulan ini</dt>
                <dd>{formatRupiah(safeToSpend.remainingGoalsDueThisMonth)}</dd>
              </div>
            </dl>
          </Card>
        </FadeIn>
      </div>

      {showBackupReminder && transactions.length > 0 ? (
        <button type="button" className="reminder-banner" onClick={onGoToBackup}>
          <CloudOff size={18} aria-hidden="true" />
          <span className="reminder-text">
            {lastBackupAt
              ? `Sudah ${backupDays} hari sejak backup terakhir. Cadangkan data lokalmu.`
              : 'Belum ada backup lokal. Ketuk untuk ekspor ke Excel/CSV/JSON.'}
          </span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      ) : null}

      <div className="search-row">
        <div className="search-box">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={filter.keyword || ''}
            onChange={(event) => onChangeFilter({ ...filter, keyword: event.target.value })}
            placeholder="Cari catatan, tag, dompet..."
            aria-label="Cari transaksi berdasarkan catatan, tag, atau dompet"
            className="search-input"
          />
          {filter.keyword ? (
            <button
              type="button"
              className="search-clear"
              aria-label="Bersihkan pencarian"
              onClick={() => onChangeFilter({ ...filter, keyword: '' })}
            >
              <X size={16} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className={cx('filter-btn', activeFilterCount > 0 && 'has-filters')}
          aria-label={
            activeFilterCount > 0
              ? `Filter transaksi (${activeFilterCount} aktif)`
              : 'Filter transaksi'
          }
          onClick={() => setFilterVisible(true)}
        >
          <SlidersHorizontal size={18} aria-hidden="true" />
          {activeFilterCount > 0 ? (
            <span className="filter-count">{activeFilterCount}</span>
          ) : null}
        </button>
      </div>

      <h2 className="list-title">Riwayat Transaksi ({transactions.length})</h2>

      {sections.length === 0 ? (
        <Card className="empty-card">
          {hasAnyQuery ? (
            <EmptyState
              icon={<Search size={26} />}
              title="Tidak ada transaksi yang cocok"
              message="Coba ubah kata kunci pencarian atau reset filter untuk melihat semua transaksi."
              actionLabel="Reset Pencarian & Filter"
              onAction={() => onChangeFilter({ type: 'all' })}
            />
          ) : (
            <EmptyState
              icon={<Wallet size={26} />}
              title="Belum ada transaksi"
              message="Catat pengeluaran atau pemasukan pertamamu lewat tombol Catat Cepat."
              actionLabel="Catat Sekarang"
              onAction={onOpenQuickAdd}
            />
          )}
        </Card>
      ) : (
        <div className="tx-sections">
          {sections.map((section) => (
            <section key={section.dateKey} className="tx-group" aria-label={section.title}>
              <h3 className="tx-date-header">{section.title}</h3>
              <div className="tx-group-card">
                {section.data.map((item) => {
                  const isIncome = item.type === 'income';
                  const isTransfer = item.type === 'transfer';
                  const isAdjustment = item.type === 'adjustment';
                  const tags = safeParseTags(item.tags);

                  const iconName = isTransfer
                    ? 'swap-horizontal-outline'
                    : isAdjustment
                      ? 'construct-outline'
                      : item.category_icon || 'pricetag-outline';

                  const iconColor = isTransfer
                    ? theme.transfer
                    : isAdjustment
                      ? theme.warning
                      : item.category_color || (isIncome ? theme.income : theme.expense);

                  const amountColor = isIncome
                    ? theme.income
                    : isTransfer
                      ? theme.transfer
                      : isAdjustment
                        ? item.amount >= 0
                          ? theme.income
                          : theme.expense
                        : theme.expense;

                  const title = isTransfer
                    ? `${item.wallet_name} ke ${item.to_wallet_name || 'Dompet'}`
                    : isAdjustment
                      ? 'Penyesuaian Saldo'
                      : item.category_name || (isIncome ? 'Pemasukan' : 'Pengeluaran');

                  const amountDisplay = isTransfer
                    ? formatRupiah(item.amount)
                    : isAdjustment
                      ? formatRupiah(item.amount, true)
                      : formatRupiah(isIncome ? item.amount : -item.amount, true);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="tx-row"
                      aria-label={`Edit transaksi: ${title}`}
                      onClick={() => onEditTransaction(item)}
                    >
                      <span
                        className="tx-icon-wrap"
                        style={{ backgroundColor: `${iconColor}1A`, color: iconColor }}
                        aria-hidden="true"
                      >
                        <DynamicIcon name={iconName} size={19} />
                      </span>
                      <span className="tx-body">
                        <span className="tx-title">{title}</span>
                        <span className="tx-meta">
                          {item.note ? `${item.note} · ` : ''}
                          {item.wallet_name}
                          {item.admin_fee > 0 ? ` · admin ${formatRupiah(item.admin_fee)}` : ''}
                        </span>
                        {tags.length > 0 ? (
                          <span className="tx-tags">{tags.map((t) => `#${t}`).join(' ')}</span>
                        ) : null}
                      </span>
                      <span className="tx-amount num" style={{ color: amountColor }}>
                        {amountDisplay}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <TransactionFilterSheet
        visible={filterVisible}
        onClose={() => setFilterVisible(false)}
        filter={filter}
        onApply={onChangeFilter}
        wallets={wallets}
        categories={categories}
      />
    </div>
  );
});
