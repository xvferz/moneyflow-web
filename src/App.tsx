import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  ChartColumn,
  ChartPie,
  House,
  LoaderCircle,
  LockKeyhole,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import { initDatabase } from '@/core/db';
import {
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
  setMeta,
} from '@/core/db/repositories';
import type {
  BudgetWithUsage,
  CategorySpendItem,
  CategoryWithMeta,
  MonthlyCashflowPoint,
  RecurringRule,
  SavingsGoal,
  TransactionDetailed,
  TransactionFilter,
  WalletWithBalance,
} from '@/core/models';
import { computeWeeklyInsights } from '@/core/utils/insights';
import { calculateSafeToSpend } from '@/core/utils/safeToSpend';
import { BudgetsScreen } from '@/features/budgets/BudgetsScreen';
import {
  describeRecurringReminder,
  getDueRecurringRules,
} from '@/features/budgets/reminders';
import { ReportsScreen } from '@/features/reports/ReportsScreen';
import { HomeScreen } from '@/features/transactions/HomeScreen';
import { QuickAddModal } from '@/features/transactions/QuickAddModal';
import { PinLockScreen } from '@/features/wallets/PinLockScreen';
import { WalletsDataScreen } from '@/features/wallets/WalletsDataScreen';
import { useFeedback } from '@/ui/feedback';
import { Button, cx } from '@/ui/components';
import { SettingsModal } from '@/ui/SettingsModal';
import {
  applyThemeToDocument,
  buildTheme,
  isPaletteId,
  rememberThemeMode,
  readThemeModeHint,
  ThemeContext,
  type PaletteId,
  type ThemeContextValue,
} from '@/ui/theme';

type TabKey = 'home' | 'reports' | 'budgets' | 'wallets';

interface TabDefinition {
  key: TabKey;
  label: string;
  sidebarLabel: string;
  icon: LucideIcon;
}

const TABS: TabDefinition[] = [
  { key: 'home', label: 'Beranda', sidebarLabel: 'Beranda', icon: House },
  { key: 'reports', label: 'Laporan', sidebarLabel: 'Laporan', icon: ChartColumn },
  { key: 'budgets', label: 'Anggaran', sidebarLabel: 'Anggaran & Rutin', icon: ChartPie },
  { key: 'wallets', label: 'Dompet', sidebarLabel: 'Dompet & Data', icon: Wallet },
];

const assetUrl = (file: string) => `${import.meta.env.BASE_URL}${file}`;

function dueKey(rule: RecurringRule): string {
  return `${rule.id}|${rule.next_run_date}`;
}

function readReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export default function App() {
  const { toast } = useFeedback();

  const [activeTab, setActiveTab] = useState<TabKey>('home');
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(readThemeModeHint);
  const [paletteId, setPaletteIdState] = useState<PaletteId>('forest');
  const [hideAmounts, setHideAmounts] = useState(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(readReducedMotion);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [splashLeaving, setSplashLeaving] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [wallets, setWallets] = useState<WalletWithBalance[]>([]);
  const [categories, setCategories] = useState<CategoryWithMeta[]>([]);
  const [transactions, setTransactions] = useState<TransactionDetailed[]>([]);
  const [allTransactions, setAllTransactions] = useState<TransactionDetailed[]>([]);
  const [monthlySummary, setMonthlySummary] = useState({
    income: 0,
    expense: 0,
    adminFee: 0,
    surplus: 0,
  });
  const [monthlySeries, setMonthlySeries] = useState<MonthlyCashflowPoint[]>([]);
  const [topCategories, setTopCategories] = useState<CategorySpendItem[]>([]);
  const [budgets, setBudgets] = useState<BudgetWithUsage[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const [meta, setMetaState] = useState<Record<string, string>>({});

  const [filter, setFilter] = useState<TransactionFilter>({ type: 'all' });
  const [quickAddVisible, setQuickAddVisible] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionDetailed | null>(null);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [backupFocusTick, setBackupFocusTick] = useState(0);

  const [dueRules, setDueRules] = useState<RecurringRule[]>([]);
  const [dismissedDueIds, setDismissedDueIds] = useState<string[]>([]);

  const initialLoadRef = useRef(false);
  const reminderToastRef = useRef(false);
  const storageToastAtRef = useRef(0);
  const filterReqRef = useRef(0);

  const theme = useMemo(() => buildTheme(themeMode, paletteId), [themeMode, paletteId]);

  useEffect(() => {
    applyThemeToDocument(theme);
    rememberThemeMode(theme.mode);
  }, [theme]);

  // Track OS reduced-motion preference so animations stay optional.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    setReducedMotion(media.matches);
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  // Brief branded splash before the app (or PIN lock) appears.
  useEffect(() => {
    const leaveDelay = readReducedMotion() ? 200 : 820;
    const hideDelay = readReducedMotion() ? 320 : 1080;
    const leaveTimer = window.setTimeout(() => setSplashLeaving(true), leaveDelay);
    const hideTimer = window.setTimeout(() => setShowSplash(false), hideDelay);
    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  // Surface IndexedDB write failures (storage disabled/full) once per burst.
  useEffect(() => {
    const onStorageError = () => {
      const now = Date.now();
      if (now - storageToastAtRef.current < 4000) return;
      storageToastAtRef.current = now;
      toast(
        'Perubahan terakhir gagal disimpan ke penyimpanan browser. Ekspor backup sekarang agar data tidak hilang.',
        { title: 'Penyimpanan Bermasalah', variant: 'error' }
      );
    };
    window.addEventListener('moneyflow:storage-error', onStorageError);
    return () => window.removeEventListener('moneyflow:storage-error', onStorageError);
  }, [toast]);

  const loadData = useCallback(
    async (activeFilter: TransactionFilter, isRefresh = false) => {
      try {
        if (isRefresh) setRefreshing(true);
        setErrorMsg(null);
        await initDatabase();

        const [
          w,
          c,
          filteredTx,
          recentTx,
          mSum,
          mSeries,
          topCats,
          bList,
          gList,
          rList,
          metaMap,
        ] = await Promise.all([
          getWalletsWithBalance(true),
          getCategoriesWithMeta(true),
          getTransactionsDetailed(activeFilter, 500),
          getTransactionsDetailed(undefined, 1000),
          getMonthlySummary(),
          getMonthlyCashflowSeries(6),
          getTopExpenseCategories(),
          getBudgetsWithUsage(),
          getSavingsGoals(),
          getRecurringRules(),
          getMetaMap(),
        ]);

        setWallets(w);
        setCategories(c);
        setTransactions(filteredTx);
        setAllTransactions(recentTx);
        setMonthlySummary(mSum);
        setMonthlySeries(mSeries);
        setTopCategories(topCats);
        setBudgets(bList);
        setGoals(gList);
        setRecurringRules(rList);
        setMetaState(metaMap);

        if (metaMap.theme_mode === 'dark' || metaMap.theme_mode === 'light') {
          setThemeMode(metaMap.theme_mode);
        }
        if (isPaletteId(metaMap.palette_id)) {
          setPaletteIdState(metaMap.palette_id);
        }
        setHideAmounts(metaMap.hide_amounts === '1');

        const pinConfigured = Boolean(metaMap.pin_hash && metaMap.pin_salt);
        if (!pinConfigured) setIsUnlocked(true);

        const due = getDueRecurringRules(rList);
        setDueRules(due);
        const dueKeys = new Set(due.map(dueKey));
        setDismissedDueIds((prev) => prev.filter((key) => dueKeys.has(key)));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat database lokal.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    if (initialLoadRef.current) return;
    initialLoadRef.current = true;
    void loadData(filter);
    // Only boot once; later reloads go through handleRefresh / handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRefresh = useCallback(() => loadData(filter, true), [filter, loadData]);

  const handleChangeFilter = useCallback(
    (next: TransactionFilter) => {
      setFilter(next);
      const reqId = filterReqRef.current + 1;
      filterReqRef.current = reqId;
      void getTransactionsDetailed(next, 500)
        .then((rows) => {
          if (reqId === filterReqRef.current) setTransactions(rows);
        })
        .catch((err: unknown) => {
          toast(err instanceof Error ? err.message : 'Gagal memuat transaksi.', {
            title: 'Gagal',
            variant: 'error',
          });
        });
    },
    [toast]
  );

  const goToTab = useCallback((tab: TabKey) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, []);

  const handleEditTransaction = useCallback((tx: TransactionDetailed) => {
    setEditingTx(tx);
    setQuickAddVisible(true);
  }, []);

  const handleOpenQuickAdd = useCallback(() => {
    setEditingTx(null);
    setQuickAddVisible(true);
  }, []);

  const handleCloseQuickAdd = useCallback(() => {
    setQuickAddVisible(false);
    setEditingTx(null);
  }, []);

  const handleQuickAddSaved = useCallback(() => {
    void loadData(filter);
  }, [filter, loadData]);

  const handleGoToBackup = useCallback(() => {
    setActiveTab('wallets');
    setBackupFocusTick((tick) => tick + 1);
  }, []);

  const handleCloseSettings = useCallback(() => {
    setSettingsVisible(false);
  }, []);

  const openSettings = useCallback(() => setSettingsVisible(true), []);

  const toggleTheme = useCallback(() => {
    const next: 'light' | 'dark' = themeMode === 'light' ? 'dark' : 'light';
    setThemeMode(next);
    void setMeta('theme_mode', next).catch((err: unknown) => {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan preferensi tema.', {
        title: 'Gagal',
        variant: 'error',
      });
    });
  }, [themeMode, toast]);

  const setPaletteId = useCallback(
    (id: PaletteId) => {
      setPaletteIdState(id);
      void setMeta('palette_id', id).catch((err: unknown) => {
        toast(err instanceof Error ? err.message : 'Gagal menyimpan palet warna.', {
          title: 'Gagal',
          variant: 'error',
        });
      });
    },
    [toast]
  );

  const toggleHideAmounts = useCallback(() => {
    setHideAmounts((prev) => {
      const next = !prev;
      void setMeta('hide_amounts', next ? '1' : '0').catch((err: unknown) => {
        toast(err instanceof Error ? err.message : 'Gagal menyimpan preferensi nominal.', {
          title: 'Gagal',
          variant: 'error',
        });
      });
      return next;
    });
  }, [toast]);

  const handleUnlock = useCallback(() => setIsUnlocked(true), []);

  const safeToSpend = useMemo(
    () => calculateSafeToSpend(wallets, recurringRules, goals),
    [wallets, recurringRules, goals]
  );

  const insights = useMemo(
    () => computeWeeklyInsights(allTransactions, new Date(), recurringRules),
    [allTransactions, recurringRules]
  );

  const pinEnabled = Boolean(meta.pin_hash && meta.pin_salt);
  const pinLength = Math.max(4, Math.min(6, Number(meta.pin_length) || 4));

  const visibleDueRules = useMemo(
    () => dueRules.filter((rule) => !dismissedDueIds.includes(dueKey(rule))),
    [dueRules, dismissedDueIds]
  );

  const handleDismissDue = useCallback(() => {
    setDismissedDueIds(dueRules.map(dueKey));
  }, [dueRules]);

  const themeContextValue = useMemo<ThemeContextValue>(
    () => ({
      theme,
      paletteId,
      reducedMotion,
      hideAmounts,
      toggleTheme,
      setPaletteId,
      openSettings,
      toggleHideAmounts,
    }),
    [theme, paletteId, reducedMotion, hideAmounts, toggleTheme, setPaletteId, openSettings, toggleHideAmounts]
  );

  const activeScreen =
    activeTab === 'home' ? (
      <HomeScreen
        wallets={wallets}
        categories={categories}
        transactions={transactions}
        monthlyIncome={monthlySummary.income}
        monthlyExpense={monthlySummary.expense}
        safeToSpend={safeToSpend}
        lastBackupAt={meta.last_backup_at || ''}
        filter={filter}
        onChangeFilter={handleChangeFilter}
        onEditTransaction={handleEditTransaction}
        onOpenQuickAdd={handleOpenQuickAdd}
        onGoToBackup={handleGoToBackup}
        refreshing={refreshing}
        onRefresh={handleRefresh}
      />
    ) : activeTab === 'reports' ? (
      <ReportsScreen
        monthlySeries={monthlySeries}
        topCategories={topCategories}
        insights={insights}
        monthlyIncome={monthlySummary.income}
        monthlyExpense={monthlySummary.expense}
        refreshing={refreshing}
        onRefresh={handleRefresh}
      />
    ) : activeTab === 'budgets' ? (
      <BudgetsScreen
        budgets={budgets}
        goals={goals}
        recurringRules={recurringRules}
        categories={categories}
        wallets={wallets}
        refreshing={refreshing}
        onRefresh={handleRefresh}
      />
    ) : (
      <WalletsDataScreen
        wallets={wallets}
        categories={categories}
        lastBackupAt={meta.last_backup_at || ''}
        refreshing={refreshing}
        onRefresh={handleRefresh}
        backupFocusTick={backupFocusTick}
      />
    );

  const locked = pinEnabled && !isUnlocked;

  // One-time in-app reminder for due recurring rules, only once the ledger is visible
  // (never on the PIN lock screen or behind the splash).
  useEffect(() => {
    if (loading || errorMsg || locked || showSplash || reminderToastRef.current) return;
    if (dueRules.length === 0) return;
    reminderToastRef.current = true;
    toast(
      `${describeRecurringReminder(dueRules[0])}${
        dueRules.length > 1 ? ` (+${dueRules.length - 1} jadwal lain)` : ''
      }`,
      { title: 'Pengingat Rutin', variant: 'info' }
    );
  }, [loading, errorMsg, locked, showSplash, dueRules, toast]);

  return (
    <ThemeContext.Provider value={themeContextValue}>
      <div className="app-root">
        {loading ? (
          <div className="app-state" role="status" aria-live="polite">
            <img src={assetUrl('brand-mark.png')} alt="" className="app-state-logo" draggable={false} />
            <p className="app-state-title">MoneyFlow</p>
            <p className="app-state-text">
              <LoaderCircle size={15} className="spin" aria-hidden="true" />
              Menyiapkan database SQLite lokal...
            </p>
          </div>
        ) : errorMsg ? (
          <div className="app-state" role="alert">
            <img src={assetUrl('brand-mark.png')} alt="" className="app-state-logo" draggable={false} />
            <h1 className="app-state-title">Gagal memuat data</h1>
            <p className="app-state-text">{errorMsg}</p>
            <Button
              label="Coba Lagi"
              icon={<RefreshCw size={16} />}
              capsule
              onClick={() => {
                setLoading(true);
                void loadData(filter);
              }}
            />
            <p className="app-state-hint">
              Data tersimpan lokal di browser ini. Jika masalah berlanjut, muat ulang halaman atau
              periksa izin penyimpanan situs.
            </p>
          </div>
        ) : locked && !showSplash ? (
          <PinLockScreen
            pinHash={meta.pin_hash}
            pinSalt={meta.pin_salt}
            pinLength={pinLength}
            onUnlock={handleUnlock}
          />
        ) : locked ? (
          <div className="app-locked-backdrop" aria-hidden="true" />
        ) : (
          <>
            <div className="app-shell">
              <aside className="sidebar">
                <div className="sidebar-brand">
                  <span className="sidebar-logo-frame" aria-hidden="true">
                    <img
                      src={assetUrl('brand-mark.png')}
                      alt=""
                      className="sidebar-logo"
                      draggable={false}
                    />
                  </span>
                  <div>
                    <p className="sidebar-name">MoneyFlow</p>
                    <p className="sidebar-tagline">Buku kas pribadi</p>
                  </div>
                </div>

                <Button
                  label="Catat Cepat"
                  icon={<Plus size={18} />}
                  capsule
                  block
                  onClick={handleOpenQuickAdd}
                  className="sidebar-cta"
                />

                <nav className="sidebar-nav" aria-label="Navigasi utama">
                  {TABS.map(({ key, sidebarLabel, icon: Icon }) => {
                    const active = activeTab === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        className={cx('sidebar-link', active && 'is-active')}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => goToTab(key)}
                      >
                        <Icon size={19} aria-hidden="true" />
                        <span>{sidebarLabel}</span>
                      </button>
                    );
                  })}
                </nav>

                <div className="sidebar-footer">
                  <button type="button" className="sidebar-settings" onClick={openSettings}>
                    <Settings size={18} aria-hidden="true" />
                    <span>Pengaturan</span>
                    {pinEnabled ? (
                      <span className="sidebar-lock" title="PIN aktif">
                        <LockKeyhole size={14} aria-hidden="true" />
                      </span>
                    ) : null}
                  </button>
                  <p className="sidebar-note">
                    <Shield size={13} aria-hidden="true" />
                    Data tersimpan lokal di browser ini.
                  </p>
                </div>
              </aside>

              <div className="app-main">
                <main className="app-content" id="main-content">
                  {visibleDueRules.length > 0 && activeTab !== 'budgets' ? (
                    <div className="due-banner" role="status">
                      <span className="due-banner-icon" aria-hidden="true">
                        <BellRing size={18} />
                      </span>
                      <div className="due-banner-body">
                        <p className="due-banner-title">
                          {visibleDueRules.length} transaksi rutin jatuh tempo
                        </p>
                        <p className="due-banner-text">
                          {describeRecurringReminder(visibleDueRules[0])}
                          {visibleDueRules.length > 1
                            ? ` dan ${visibleDueRules.length - 1} jadwal lain.`
                            : ''}
                        </p>
                      </div>
                      <Button
                        label="Lihat"
                        variant="soft"
                        size="sm"
                        capsule
                        onClick={() => goToTab('budgets')}
                      />
                      <button
                        type="button"
                        className="due-banner-close"
                        aria-label="Tutup pengingat transaksi rutin"
                        onClick={handleDismissDue}
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                  {activeScreen}
                </main>
              </div>

              <nav className="bottom-nav" aria-label="Navigasi utama">
                {TABS.map(({ key, label, icon: Icon }, index) => {
                  const active = activeTab === key;
                  return (
                    <Fragment key={key}>
                      {index === 2 ? (
                        <span className="bottom-nav-spacer" aria-hidden="true" />
                      ) : null}
                      <button
                        type="button"
                        className={cx('bottom-nav-item', active && 'is-active')}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => goToTab(key)}
                      >
                        <span className="bottom-nav-icon">
                          <Icon size={21} aria-hidden="true" />
                        </span>
                        <span className="bottom-nav-label">{label}</span>
                      </button>
                    </Fragment>
                  );
                })}
              </nav>

              <button
                type="button"
                className={cx('mobile-fab', quickAddVisible && 'is-open')}
                aria-label="Catat cepat transaksi"
                onClick={handleOpenQuickAdd}
              >
                <Plus size={26} aria-hidden="true" />
              </button>
            </div>

            <QuickAddModal
              visible={quickAddVisible}
              onClose={handleCloseQuickAdd}
              onSaved={handleQuickAddSaved}
              wallets={wallets}
              categories={categories}
              editingTx={editingTx}
            />

            <SettingsModal
              visible={settingsVisible}
              onClose={handleCloseSettings}
              pinEnabled={pinEnabled}
              onRefresh={handleRefresh}
              onOpenBackup={handleGoToBackup}
            />
          </>
        )}

        {showSplash ? (
          <div className={cx('splash', splashLeaving && 'is-leaving')} aria-hidden="true">
            <div className="splash-logo-frame">
              <img
                src={assetUrl('moneyflow-logo.png')}
                alt=""
                className="splash-logo"
                draggable={false}
              />
            </div>
          </div>
        ) : null}
      </div>
    </ThemeContext.Provider>
  );
}
