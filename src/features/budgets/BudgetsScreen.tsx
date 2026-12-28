import { useMemo, useState, type FormEvent } from 'react';
import {
  ChartPie,
  Pencil,
  Plus,
  Repeat,
  Target,
  Trash2,
} from 'lucide-react';
import {
  FREQUENCY_LABELS,
  type BudgetPeriodType,
  type BudgetWithUsage,
  type CategoryWithMeta,
  type RecurringFrequency,
  type RecurringRule,
  type RecurringTemplateTx,
  type SavingsGoal,
  type WalletWithBalance,
} from '@/core/models';
import {
  contributeToSavingsGoal,
  deleteBudget,
  deleteRecurringRule,
  deleteSavingsGoal,
  executeRecurringRuleNow,
  saveRecurringRule,
  saveSavingsGoal,
  toggleRecurringRule,
  upsertBudget,
} from '@/core/db/repositories';
import {
  formatRupiahDisplay,
  formatShortDate,
  formatThousandInput,
  getMonthKey,
  getWeekKey,
  parseUnsignedIntegerInput,
  toIsoDateTime,
} from '@/core/utils/format';
import { useFeedback } from '@/ui/feedback';
import { DynamicIcon } from '@/ui/Icon';
import {
  Button,
  Card,
  Chip,
  DateTimeInput,
  FadeIn,
  Field,
  IconButton,
  MoneyInput,
  ProgressBar,
  ScreenHeader,
  Segmented,
  SheetModal,
} from '@/ui/components';
import { useTheme } from '@/ui/theme';
import { isRecurringRuleDue, parseRecurringTemplate } from './reminders';

interface BudgetsScreenProps {
  budgets: BudgetWithUsage[];
  goals: SavingsGoal[];
  recurringRules: RecurringRule[];
  categories: CategoryWithMeta[];
  wallets: WalletWithBalance[];
  refreshing: boolean;
  onRefresh: () => void | Promise<void>;
}

type SubTab = 'budgets' | 'goals' | 'recurring';

const SUB_TABS: Array<{ value: SubTab; label: string }> = [
  { value: 'budgets', label: 'Anggaran' },
  { value: 'goals', label: 'Target' },
  { value: 'recurring', label: 'Rutin' },
];

export function BudgetsScreen({
  budgets,
  goals,
  recurringRules,
  categories,
  wallets,
  refreshing,
  onRefresh,
}: BudgetsScreenProps) {
  const { theme, hideAmounts } = useTheme();
  const { toast, confirm } = useFeedback();
  const [subTab, setSubTab] = useState<SubTab>('budgets');

  // Budget modal
  const [budgetModal, setBudgetModal] = useState(false);
  const [bCatId, setBCatId] = useState('');
  const [bLimit, setBLimit] = useState('');
  const [bPeriod, setBPeriod] = useState<BudgetPeriodType>('monthly');
  const [savingBudget, setSavingBudget] = useState(false);

  // Goal modal
  const [goalModal, setGoalModal] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [gName, setGName] = useState('');
  const [gTarget, setGTarget] = useState('');
  const [gCurrent, setGCurrent] = useState('');
  const [gDate, setGDate] = useState('');
  const [gWalletId, setGWalletId] = useState<string | null>(null);
  const [savingGoal, setSavingGoal] = useState(false);

  // Contribute modal
  const [contribGoal, setContribGoal] = useState<SavingsGoal | null>(null);
  const [contribRaw, setContribRaw] = useState('');
  const [contributing, setContributing] = useState(false);

  // Recurring modal
  const [recModal, setRecModal] = useState(false);
  const [rNote, setRNote] = useState('');
  const [rAmount, setRAmount] = useState('');
  const [rType, setRType] = useState<'expense' | 'income'>('expense');
  const [rWalletId, setRWalletId] = useState('');
  const [rCatId, setRCatId] = useState<string | null>(null);
  const [rFreq, setRFreq] = useState<RecurringFrequency>('monthly');
  const [rNextDate, setRNextDate] = useState(toIsoDateTime());
  const [rNextValid, setRNextValid] = useState(true);
  const [savingRecurring, setSavingRecurring] = useState(false);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense' && c.is_archived === 0 && !c.parent_id),
    [categories]
  );
  const incomeCategories = useMemo(
    () => categories.filter((c) => c.type === 'income' && c.is_archived === 0 && !c.parent_id),
    [categories]
  );
  const activeWallets = useMemo(() => wallets.filter((w) => w.is_archived === 0), [wallets]);

  const recurringCategories = rType === 'income' ? incomeCategories : expenseCategories;

  const showError = (title: string, err: unknown, fallback: string) => {
    toast(err instanceof Error ? err.message : fallback, { title, variant: 'error' });
  };

  // -------------------------------------------------------------------------
  // Budgets
  // -------------------------------------------------------------------------
  const openAddBudget = () => {
    setBCatId(expenseCategories[0]?.id || '');
    setBLimit('');
    setBPeriod('monthly');
    setBudgetModal(true);
  };

  const handleSaveBudget = async (event?: FormEvent) => {
    event?.preventDefault();
    try {
      setSavingBudget(true);
      const limit = parseUnsignedIntegerInput(bLimit);
      await upsertBudget({
        category_id: bCatId,
        limit_amount: limit,
        period_type: bPeriod,
        period_key: bPeriod === 'monthly' ? getMonthKey() : getWeekKey(),
      });
      setBudgetModal(false);
      await onRefresh();
      toast('Anggaran berhasil disimpan.');
    } catch (err) {
      showError('Gagal', err, 'Periksa input anggaran.');
    } finally {
      setSavingBudget(false);
    }
  };

  const handleDeleteBudget = async (budget: BudgetWithUsage) => {
    const ok = await confirm({
      title: 'Hapus Anggaran',
      message: `Hapus anggaran ${budget.category_name}? Riwayat transaksi tidak ikut terhapus.`,
      confirmLabel: 'Hapus',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteBudget(budget.id);
      await onRefresh();
      toast('Anggaran dihapus.');
    } catch (err) {
      showError('Gagal', err, 'Gagal menghapus anggaran.');
    }
  };

  // -------------------------------------------------------------------------
  // Goals
  // -------------------------------------------------------------------------
  const openAddGoal = (goal?: SavingsGoal) => {
    if (goal) {
      setEditingGoalId(goal.id);
      setGName(goal.name);
      setGTarget(formatThousandInput(String(goal.target_amount)));
      setGCurrent(formatThousandInput(String(goal.current_amount)));
      setGDate(goal.target_date ? goal.target_date.slice(0, 10) : '');
      setGWalletId(goal.wallet_id);
    } else {
      setEditingGoalId(null);
      setGName('');
      setGTarget('');
      setGCurrent('0');
      setGDate('');
      setGWalletId(null);
    }
    setGoalModal(true);
  };

  const handleSaveGoal = async (event?: FormEvent) => {
    event?.preventDefault();
    try {
      setSavingGoal(true);
      const targetDate = gDate.trim() ? `${gDate.trim()} 09:00:00` : null;
      await saveSavingsGoal({
        id: editingGoalId || undefined,
        name: gName,
        target_amount: parseUnsignedIntegerInput(gTarget),
        current_amount: parseUnsignedIntegerInput(gCurrent),
        target_date: targetDate,
        wallet_id: gWalletId,
      });
      setGoalModal(false);
      await onRefresh();
      toast(editingGoalId ? 'Target tabungan diperbarui.' : 'Target tabungan ditambahkan.');
    } catch (err) {
      showError('Gagal', err, 'Periksa input target.');
    } finally {
      setSavingGoal(false);
    }
  };

  const handleDeleteGoal = async (goal: SavingsGoal) => {
    const ok = await confirm({
      title: 'Hapus Target',
      message: `Hapus target "${goal.name}"? Progres yang sudah tercatat tidak bisa dikembalikan.`,
      confirmLabel: 'Hapus',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteSavingsGoal(goal.id);
      await onRefresh();
      toast('Target tabungan dihapus.');
    } catch (err) {
      showError('Gagal', err, 'Gagal menghapus target.');
    }
  };

  const handleContributeGoal = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!contribGoal) return;
    const delta = parseUnsignedIntegerInput(contribRaw);
    if (delta <= 0) {
      toast('Masukkan jumlah setoran lebih dari Rp0.', {
        title: 'Nominal kosong',
        variant: 'warning',
      });
      return;
    }
    try {
      setContributing(true);
      await contributeToSavingsGoal(contribGoal.id, delta);
      const goalName = contribGoal.name;
      setContribGoal(null);
      setContribRaw('');
      await onRefresh();
      toast(`Setoran ${formatRupiahDisplay(delta, hideAmounts)} dicatat untuk ${goalName}.`);
    } catch (err) {
      showError('Gagal', err, 'Gagal menambah progres.');
    } finally {
      setContributing(false);
    }
  };

  // -------------------------------------------------------------------------
  // Recurring rules
  // -------------------------------------------------------------------------
  const openAddRecurring = () => {
    setRNote('');
    setRAmount('');
    setRType('expense');
    setRWalletId(activeWallets[0]?.id || '');
    setRCatId(expenseCategories[0]?.id || null);
    setRFreq('monthly');
    setRNextDate(toIsoDateTime());
    setRNextValid(true);
    setRecModal(true);
  };

  const handleSaveRecurring = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!rNextValid) {
      toast('Tanggal atau jam jadwal rutin tidak valid. Gunakan format DD/MM/YYYY dan HH:mm.', {
        title: 'Jadwal tidak valid',
        variant: 'warning',
      });
      return;
    }
    try {
      setSavingRecurring(true);
      const tpl: RecurringTemplateTx = {
        type: rType,
        amount: parseUnsignedIntegerInput(rAmount),
        admin_fee: 0,
        wallet_id: rWalletId,
        to_wallet_id: null,
        category_id: rCatId,
        note: rNote.trim() || 'Tagihan rutin',
        tags: ['rutin'],
      };
      await saveRecurringRule({
        template_tx: tpl,
        frequency: rFreq,
        next_run_date: rNextDate.trim() || toIsoDateTime(),
        is_active: true,
      });
      setRecModal(false);
      await onRefresh();
      toast('Jadwal rutin disimpan. Pengingat akan muncul di aplikasi saat jatuh tempo.');
    } catch (err) {
      showError('Gagal', err, 'Periksa input transaksi rutin.');
    } finally {
      setSavingRecurring(false);
    }
  };

  const handleToggleRecurring = async (rule: RecurringRule, next: boolean) => {
    try {
      await toggleRecurringRule(rule.id, next);
      await onRefresh();
    } catch (err) {
      showError('Gagal', err, 'Gagal mengubah jadwal rutin.');
    }
  };

  const handleRunRecurring = async (rule: RecurringRule) => {
    try {
      await executeRecurringRuleNow(rule);
      await onRefresh();
      toast('Transaksi rutin berhasil dicatat dan jadwal berikutnya sudah digeser.', {
        title: 'Tercatat',
      });
    } catch (err) {
      showError('Gagal', err, 'Gagal mencatat transaksi rutin.');
    }
  };

  const handleDeleteRecurring = async (rule: RecurringRule) => {
    const tpl = parseRecurringTemplate(rule);
    const ok = await confirm({
      title: 'Hapus Jadwal Rutin',
      message: `Hapus jadwal "${tpl.note || 'Transaksi rutin'}"? Transaksi yang sudah tercatat tidak ikut terhapus.`,
      confirmLabel: 'Hapus',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteRecurringRule(rule.id);
      await onRefresh();
      toast('Jadwal rutin dihapus.');
    } catch (err) {
      showError('Gagal', err, 'Gagal menghapus jadwal rutin.');
    }
  };

  const handlePrimaryAdd = () => {
    if (subTab === 'budgets') openAddBudget();
    else if (subTab === 'goals') openAddGoal();
    else openAddRecurring();
  };

  const addCtaLabel =
    subTab === 'budgets'
      ? 'Tambah Anggaran'
      : subTab === 'goals'
        ? 'Tambah Target'
        : 'Tambah Jadwal Rutin';

  const hasTabItems =
    subTab === 'budgets'
      ? budgets.length > 0
      : subTab === 'goals'
        ? goals.length > 0
        : recurringRules.length > 0;

  return (
    <div className="screen screen-budgets">
      <ScreenHeader title="Anggaran & Rutin" subtitle="Batas belanja, target, dan tagihan" />
      {refreshing ? (
        <div className="refresh-line" role="status">
          Memuat ulang data...
        </div>
      ) : null}

      <div className="budgets-toolbar">
        <Segmented
          options={SUB_TABS}
          value={subTab}
          onChange={setSubTab}
          ariaLabel="Bagian anggaran, target, dan rutin"
        />
        {hasTabItems ? (
          <Button
            label={addCtaLabel}
            icon={<Plus size={17} />}
            capsule
            onClick={handlePrimaryAdd}
            className="budgets-add-btn"
          />
        ) : null}
      </div>

      {subTab === 'budgets' ? (
        budgets.length === 0 ? (
          <Card className="empty-card">
            <div className="empty-state">
              <div className="empty-icon" aria-hidden="true">
                <ChartPie size={26} />
              </div>
              <h3 className="empty-title">Belum ada anggaran</h3>
              <p className="empty-msg">
                Tetapkan batas mingguan atau bulanan per kategori untuk memantau pemakaian.
              </p>
              <Button label="Buat Anggaran" capsule onClick={openAddBudget} className="empty-action" />
            </div>
          </Card>
        ) : (
          <FadeIn delay={30}>
            <div className="card-grid">
              {budgets.map((b) => {
                const pct = Math.round(b.ratio * 100);
                const statusColor =
                  b.ratio >= 1
                    ? theme.expense
                    : b.ratio >= 0.8
                      ? theme.warning
                      : theme.income;
                const statusLabel =
                  b.ratio >= 1 ? 'Melebihi' : b.ratio >= 0.8 ? 'Hampir habis' : 'Aman';
                return (
                  <Card key={b.id} className="item-card">
                    <div className="item-header">
                      <div className="item-title-row">
                        <span
                          className="item-icon"
                          style={{ backgroundColor: `${b.category_color}1F`, color: b.category_color }}
                          aria-hidden="true"
                        >
                          <DynamicIcon name={b.category_icon} size={18} />
                        </span>
                        <div className="item-title-text">
                          <h3 className="item-title">{b.category_name}</h3>
                          <p className="item-meta">
                            {b.period_type === 'monthly' ? 'Bulanan' : 'Mingguan'} · {b.period_key}
                          </p>
                        </div>
                      </div>
                      <div className="item-right-meta">
                        <span className="status-text" style={{ color: statusColor }}>
                          {statusLabel} ({pct}%)
                        </span>
                        <IconButton
                          label={`Hapus anggaran ${b.category_name}`}
                          size="sm"
                          onClick={() => void handleDeleteBudget(b)}
                        >
                          <Trash2 size={17} aria-hidden="true" />
                        </IconButton>
                      </div>
                    </div>
                    <ProgressBar ratio={b.ratio} color={statusColor} height={9} label={`Pemakaian anggaran ${b.category_name}`} />
                    <div className="item-footer">
                      <span className="footer-text num">
                        Terpakai {formatRupiahDisplay(b.spent_amount, hideAmounts)}
                      </span>
                      <span className="footer-text muted num">
                        Batas {formatRupiahDisplay(b.limit_amount, hideAmounts)}
                      </span>
                    </div>
                  </Card>
                );
              })}
            </div>
          </FadeIn>
        )
      ) : null}

      {subTab === 'goals' ? (
        goals.length === 0 ? (
          <Card className="empty-card">
            <div className="empty-state">
              <div className="empty-icon" aria-hidden="true">
                <Target size={26} />
              </div>
              <h3 className="empty-title">Belum ada target tabungan</h3>
              <p className="empty-msg">
                Buat target seperti Dana Darurat atau Beli Laptop untuk melacak progres.
              </p>
              <Button label="Buat Target" capsule onClick={() => openAddGoal()} className="empty-action" />
            </div>
          </Card>
        ) : (
          <FadeIn delay={30}>
            <div className="card-grid">
              {goals.map((g) => {
                const ratio = g.target_amount > 0 ? g.current_amount / g.target_amount : 0;
                const pct = Math.min(100, Math.round(ratio * 100));
                const done = g.is_completed === 1;
                return (
                  <Card key={g.id} className="item-card">
                    <div className="item-header">
                      <div className="item-title-text">
                        <h3 className="item-title">{g.name}</h3>
                        <p className="item-meta">
                          {g.target_date ? `Target: ${formatShortDate(g.target_date)}` : 'Tanpa tenggat'}
                          {done ? ' · Tercapai' : ''}
                        </p>
                      </div>
                      <span
                        className="status-text"
                        style={{ color: done ? theme.income : theme.primary }}
                      >
                        {pct}%
                      </span>
                    </div>
                    <ProgressBar
                      ratio={ratio}
                      color={done ? theme.income : theme.primary}
                      height={9}
                      label={`Progres target ${g.name}`}
                    />
                    <div className="item-footer">
                      <span className="footer-text num">
                        {formatRupiahDisplay(g.current_amount, hideAmounts)} /{' '}
                        {formatRupiahDisplay(g.target_amount, hideAmounts)}
                      </span>
                    </div>
                    <div className="goal-actions">
                      <Button
                        label="Tambah Dana"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setContribGoal(g);
                          setContribRaw('');
                        }}
                        className="goal-action-btn"
                      />
                      <IconButton label={`Edit target ${g.name}`} size="sm" bordered onClick={() => openAddGoal(g)}>
                        <Pencil size={16} aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        label={`Hapus target ${g.name}`}
                        size="sm"
                        bordered
                        tone="danger"
                        onClick={() => void handleDeleteGoal(g)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </IconButton>
                    </div>
                  </Card>
                );
              })}
            </div>
          </FadeIn>
        )
      ) : null}

      {subTab === 'recurring' ? (
        recurringRules.length === 0 ? (
          <Card className="empty-card">
            <div className="empty-state">
              <div className="empty-icon" aria-hidden="true">
                <Repeat size={26} />
              </div>
              <h3 className="empty-title">Belum ada transaksi rutin</h3>
              <p className="empty-msg">
                Jadwalkan tagihan listrik, sewa, atau gaji agar terlihat di Safe-to-Spend dan
                pengingat di aplikasi.
              </p>
              <Button label="Buat Rutin" capsule onClick={openAddRecurring} className="empty-action" />
            </div>
          </Card>
        ) : (
          <FadeIn delay={30}>
            <div className="card-grid">
              {recurringRules.map((rule) => {
                const tpl = parseRecurringTemplate(rule);
                const walletName = wallets.find((w) => w.id === tpl.wallet_id)?.name || 'Dompet';
                const due = isRecurringRuleDue(rule);
                return (
                  <Card key={rule.id} className="item-card">
                    <div className="item-header">
                      <div className="item-title-text">
                        <div className="rec-title-line">
                          <h3 className="item-title">{tpl.note || 'Transaksi rutin'}</h3>
                          {due ? <span className="due-badge">Jatuh tempo</span> : null}
                        </div>
                        <p className="item-meta">
                          {FREQUENCY_LABELS[rule.frequency]} · {walletName} · Jadwal:{' '}
                          {formatShortDate(rule.next_run_date)}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={rule.is_active === 1}
                        aria-label={`Aktifkan jadwal ${tpl.note || 'transaksi rutin'}`}
                        className={`switch ${rule.is_active === 1 ? 'on' : ''}`}
                        onClick={() => void handleToggleRecurring(rule, rule.is_active !== 1)}
                      >
                        <span className="switch-thumb" aria-hidden="true" />
                      </button>
                    </div>
                    <div className="item-footer">
                      <span
                        className="footer-amount num"
                        style={{ color: tpl.type === 'income' ? theme.income : theme.expense }}
                      >
                        {formatRupiahDisplay(tpl.amount, hideAmounts)}
                      </span>
                      <div className="rec-actions">
                        <Button
                          label="Catat Sekarang"
                          variant="soft"
                          size="sm"
                          capsule
                          onClick={() => void handleRunRecurring(rule)}
                        />
                        <IconButton
                          label={`Hapus jadwal ${tpl.note || 'transaksi rutin'}`}
                          size="sm"
                          tone="danger"
                          onClick={() => void handleDeleteRecurring(rule)}
                        >
                          <Trash2 size={17} aria-hidden="true" />
                        </IconButton>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          </FadeIn>
        )
      ) : null}

      {/* Budget Modal */}
      <SheetModal visible={budgetModal} onClose={() => setBudgetModal(false)} title="Tambah Anggaran">
        <form className="form-stack" onSubmit={(event) => void handleSaveBudget(event)}>
          <Field label="Periode">
            <div className="chip-row">
              <Chip label="Bulanan" active={bPeriod === 'monthly'} onClick={() => setBPeriod('monthly')} />
              <Chip label="Mingguan" active={bPeriod === 'weekly'} onClick={() => setBPeriod('weekly')} />
            </div>
          </Field>
          <Field label="Kategori">
            <div className="chip-row">
              {expenseCategories.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  active={bCatId === c.id}
                  color={c.color}
                  onClick={() => setBCatId(c.id)}
                />
              ))}
            </div>
          </Field>
          <Field label="Batas Nominal (Rp)" htmlFor="budget-limit">
            <MoneyInput id="budget-limit" value={bLimit} onChangeValue={setBLimit} placeholder="1.500.000" />
          </Field>
          <Button type="submit" label="Simpan Anggaran" capsule block loading={savingBudget} className="modal-submit" />
        </form>
      </SheetModal>

      {/* Goal Modal */}
      <SheetModal
        visible={goalModal}
        onClose={() => setGoalModal(false)}
        title={editingGoalId ? 'Edit Target Tabungan' : 'Target Tabungan Baru'}
      >
        <form className="form-stack" onSubmit={(event) => void handleSaveGoal(event)}>
          <Field label="Nama Target" htmlFor="goal-name">
            <input
              id="goal-name"
              className="text-input"
              value={gName}
              onChange={(event) => setGName(event.target.value)}
              placeholder="Contoh: Dana Darurat"
              autoComplete="off"
            />
          </Field>
          <div className="form-two-col">
            <Field label="Nominal Target (Rp)" htmlFor="goal-target">
              <MoneyInput id="goal-target" value={gTarget} onChangeValue={setGTarget} placeholder="10.000.000" />
            </Field>
            <Field label="Terkumpul Saat Ini (Rp)" htmlFor="goal-current">
              <MoneyInput id="goal-current" value={gCurrent} onChangeValue={setGCurrent} placeholder="0" />
            </Field>
          </div>
          <Field label="Tenggat (opsional)" htmlFor="goal-date">
            <input
              id="goal-date"
              className="text-input"
              type="date"
              value={gDate}
              onChange={(event) => setGDate(event.target.value)}
            />
          </Field>
          <Field label="Dompet terkait (opsional)">
            <div className="chip-row">
              <Chip label="Tidak terkait" active={!gWalletId} onClick={() => setGWalletId(null)} />
              {activeWallets.map((w) => (
                <Chip
                  key={w.id}
                  label={w.name}
                  active={gWalletId === w.id}
                  onClick={() => setGWalletId(gWalletId === w.id ? null : w.id)}
                />
              ))}
            </div>
          </Field>
          <Button
            type="submit"
            label={editingGoalId ? 'Simpan Perubahan' : 'Simpan Target'}
            block
            loading={savingGoal}
            className="modal-submit"
          />
        </form>
      </SheetModal>

      {/* Contribute Goal Modal */}
      <SheetModal
        visible={!!contribGoal}
        onClose={() => setContribGoal(null)}
        title={`Tambah Dana: ${contribGoal?.name || ''}`}
      >
        <form className="form-stack" onSubmit={(event) => void handleContributeGoal(event)}>
          {contribGoal ? (
            <p className="sheet-lead">
              Terkumpul {formatRupiahDisplay(contribGoal.current_amount, hideAmounts)} dari target{' '}
              {formatRupiahDisplay(contribGoal.target_amount, hideAmounts)}.
            </p>
          ) : null}
          <Field label="Nominal Setoran (Rp)" htmlFor="goal-contrib">
            <MoneyInput
              id="goal-contrib"
              value={contribRaw}
              onChangeValue={setContribRaw}
              placeholder="250.000"
              autoFocus
            />
          </Field>
          <Button type="submit" label="Tambahkan" capsule block loading={contributing} className="modal-submit" />
        </form>
      </SheetModal>

      {/* Recurring Modal */}
      <SheetModal visible={recModal} onClose={() => setRecModal(false)} title="Transaksi Berulang Baru">
        <form className="form-stack" onSubmit={(event) => void handleSaveRecurring(event)}>
          <Field label="Jenis Transaksi">
            <div className="chip-row">
              <Chip
                label="Pengeluaran"
                active={rType === 'expense'}
                color={theme.expense}
                onClick={() => {
                  setRType('expense');
                  setRCatId(expenseCategories[0]?.id || null);
                }}
              />
              <Chip
                label="Pemasukan"
                active={rType === 'income'}
                color={theme.income}
                onClick={() => {
                  setRType('income');
                  setRCatId(incomeCategories[0]?.id || null);
                }}
              />
            </div>
          </Field>
          <Field label="Nama Tagihan / Rutin" htmlFor="rec-note">
            <input
              id="rec-note"
              className="text-input"
              value={rNote}
              onChange={(event) => setRNote(event.target.value)}
              placeholder="Contoh: Listrik PLN / Kos / Gaji"
              autoComplete="off"
            />
          </Field>
          <Field label="Nominal (Rp)" htmlFor="rec-amount">
            <MoneyInput id="rec-amount" value={rAmount} onChangeValue={setRAmount} placeholder="300.000" />
          </Field>
          <Field label="Frekuensi">
            <div className="chip-row">
              {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((f) => (
                <Chip
                  key={f}
                  label={FREQUENCY_LABELS[f]}
                  active={rFreq === f}
                  onClick={() => setRFreq(f)}
                />
              ))}
            </div>
          </Field>
          <Field label="Dompet">
            <div className="chip-row">
              {activeWallets.map((w) => (
                <Chip
                  key={w.id}
                  label={w.name}
                  active={rWalletId === w.id}
                  onClick={() => setRWalletId(w.id)}
                />
              ))}
            </div>
          </Field>
          <Field label="Kategori">
            <div className="chip-row">
              {recurringCategories.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  active={rCatId === c.id}
                  color={c.color}
                  onClick={() => setRCatId(c.id)}
                />
              ))}
            </div>
          </Field>
          <Field
            label="Jadwal Berikutnya"
            htmlFor="rec-next"
            hint="Pengingat jatuh tempo muncul di dalam aplikasi saat MoneyFlow dibuka."
          >
            <DateTimeInput
              id="rec-next"
              value={rNextDate}
              onChange={setRNextDate}
              onValidChange={setRNextValid}
            />
          </Field>
          <Button
            type="submit"
            label="Simpan Jadwal"
            block
            loading={savingRecurring}
            className="modal-submit"
          />
        </form>
      </SheetModal>
    </div>
  );
}
