import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  CloudOff,
  Eye,
  EyeOff,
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
  TransactionType,
  WalletWithBalance,
} from '@/core/models';
import {
  daysSince,
  formatDateHeader,
  formatRupiahDisplay,
  formatTimeOnly,
  getMonthKey,
  getMonthLabel,
  safeParseTags,
} from '@/core/utils/format';
import { DynamicIcon } from '@/ui/Icon';
import {
  Card,
  Chip,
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

const TYPE_CHIPS: Array<{ value: TransactionType | 'all'; label: string }> = [
  { value: 'all', label: 'Semua' },
  { value: 'income', label: 'Masuk' },
  { value: 'expense', label: 'Keluar' },
  { value: 'transfer', label: 'Transfer' },
];

const SAFE_RING_RADIUS = 26;
const SAFE_RING_CIRCUMFERENCE = 2 * Math.PI * SAFE_RING_RADIUS;

function SafeToSpendRing({
  ratio,
  percent,
  deficit,
}: {
  ratio: number;
  percent: number;
  deficit: boolean;
}) {
  const { reducedMotion } = useTheme();
  const [ready, setReady] = useState(reducedMotion);

  useEffect(() => {
    if (reducedMotion) {
      setReady(true);
      return undefined;
    }
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, [reducedMotion]);

  const safeRatio = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0));
  const offset = SAFE_RING_CIRCUMFERENCE * (1 - (ready ? safeRatio : 0));

  return (
    <svg
      className={cx('safe-ring', deficit && 'is-deficit')}
      viewBox="0 0 64 64"
      width="64"
      height="64"
      role="img"
      aria-label={`${percent}% sisa dana aman dari saldo likuid`}
    >
      <circle
        className="safe-ring-track"
        cx="32"
        cy="32"
        r={SAFE_RING_RADIUS}
        fill="none"
        strokeWidth="6"
      />
      <circle
        className="safe-ring-progress"
        cx="32"
        cy="32"
        r={SAFE_RING_RADIUS}
        fill="none"
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={SAFE_RING_CIRCUMFERENCE}
        strokeDashoffset={offset}
        transform="rotate(-90 32 32)"
      />
      <text
        className="safe-ring-text num"
        x="32"
        y="32"
        textAnchor="middle"
        dominantBaseline="central"
      >
        {percent}%
      </text>
    </svg>
  );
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
  const { theme, openSettings, hideAmounts, toggleHideAmounts } = useTheme();
  const [filterVisible, setFilterVisible] = useState(false);

  const safeRatio = useMemo(() => {
    if (safeToSpend.eligibleBalance <= 0) return 0;
    return Math.max(0, Math.min(1, safeToSpend.rawAvailable / safeToSpend.eligibleBalance));
  }, [safeToSpend]);
  const safePercent = Math.round(safeRatio * 100);

  const rupiahFormatter = (value: number) => formatRupiahDisplay(value, hideAmounts);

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
              label={hideAmounts ? 'Tampilkan nominal' : 'Sembunyikan nominal'}
              bordered
              aria-pressed={hideAmounts}
              onClick={toggleHideAmounts}
              className="eye-toggle-btn"
            >
              {hideAmounts ? (
                <EyeOff size={17} aria-hidden="true" />
              ) : (
                <Eye size={17} aria-hidden="true" />
              )}
            </IconButton>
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
              <RollingCurrency value={netBalance} formatter={rupiahFormatter} className="hero-amount" />
            </div>
            <div>
              <div className="hero-divider" />
              <div className="hero-sub-row">
                <div className="hero-stat">
                  <p className="hero-stat-label">Masuk</p>
                  <RollingCurrency
                    value={monthlyIncome}
                    formatter={rupiahFormatter}
                    className="hero-stat-val"
                  />
                </div>
                <div className="hero-stat hero-stat-right">
                  <p className="hero-stat-label">Keluar</p>
                  <RollingCurrency
                    value={monthlyExpense}
                    formatter={rupiahFormatter}
                    className="hero-stat-val"
                  />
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
                    formatter={rupiahFormatter}
                    className="safe-value"
                  />
                  <p className="safe-note">
                    {safeToSpend.isDeficit
                      ? `Defisit ${formatRupiahDisplay(safeToSpend.deficitAmount, hideAmounts)} setelah tagihan rutin & target bulan ini.`
                      : `Sisa ${formatRupiahDisplay(safeToSpend.rawAvailable, hideAmounts)} setelah tagihan & target bulan ini.`}
                  </p>
                </div>
                <div className="safe-ring-col">
                  <SafeToSpendRing
                    ratio={safeRatio}
                    percent={safePercent}
                    deficit={safeToSpend.isDeficit}
                  />
                  <span className="safe-status">
                    {safeToSpend.isDeficit ? 'Defisit' : `${safeToSpend.remainingDays} hari`}
                  </span>
                </div>
              </div>
            </div>
            <dl className="safe-breakdown">
              <div>
                <dt>Saldo likuid</dt>
                <dd>{formatRupiahDisplay(safeToSpend.eligibleBalance, hideAmounts)}</dd>
              </div>
              <div>
                <dt>Tagihan rutin</dt>
                <dd>{formatRupiahDisplay(safeToSpend.remainingRecurringThisMonth, hideAmounts)}</dd>
              </div>
              <div>
                <dt>Target bulan ini</dt>
                <dd>{formatRupiahDisplay(safeToSpend.remainingGoalsDueThisMonth, hideAmounts)}</dd>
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
            placeholder="Cari catatan, tag, dompet, kategori, nominal..."
            aria-label="Cari transaksi berdasarkan catatan, tag, dompet, kategori, atau nominal"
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

      <div className="type-chips" role="group" aria-label="Filter tipe transaksi">
        {TYPE_CHIPS.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            active={(filter.type ?? 'all') === option.value}
            color={
              option.value === 'income'
                ? theme.income
                : option.value === 'expense'
                  ? theme.expense
                  : option.value === 'transfer'
                    ? theme.transfer
                    : undefined
            }
            onClick={() => onChangeFilter({ ...filter, type: option.value })}
          />
        ))}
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
                    ? formatRupiahDisplay(item.amount, hideAmounts)
                    : isAdjustment
                      ? formatRupiahDisplay(item.amount, hideAmounts, true)
                      : formatRupiahDisplay(isIncome ? item.amount : -item.amount, hideAmounts, true);

                  const metaParts: string[] = [];
                  if (item.note) metaParts.push(item.note);
                  if (item.wallet_name) metaParts.push(item.wallet_name);
                  if (item.admin_fee > 0) {
                    metaParts.push(`admin ${formatRupiahDisplay(item.admin_fee, hideAmounts)}`);
                  }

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
                          <span className="tx-time num">{formatTimeOnly(item.date)}</span>
                          {metaParts.length > 0 ? ` · ${metaParts.join(' · ')}` : ''}
                        </span>
                        {tags.length > 0 ? (
                          <span className="tx-tags">
                            {tags.map((tag) => (
                              <span key={tag} className="tx-tag-chip">
                                #{tag}
                              </span>
                            ))}
                          </span>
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
