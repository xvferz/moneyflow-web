import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Archive,
  Check,
  ChevronRight,
  Database,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  WALLET_TYPE_ICONS,
  WALLET_TYPE_LABELS,
  type CategoryType,
  type CategoryWithMeta,
  type WalletType,
  type WalletWithBalance,
} from '@/core/models';
import {
  archiveOrDeleteCategory,
  archiveOrDeleteWallet,
  createCategory,
  createWallet,
  reconcileWalletBalance,
  restoreCategory,
  restoreWallet,
  updateCategory,
  updateWallet,
} from '@/core/db/repositories';
import { clearAllFinancialData, loadSampleData } from '@/core/db/sampleData';
import {
  formatRupiahDisplay,
  formatThousandInput,
  parseIntegerInput,
} from '@/core/utils/format';
import { BackupPanel } from '@/features/backup/BackupPanel';
import { useFeedback } from '@/ui/feedback';
import { DynamicIcon } from '@/ui/Icon';
import {
  Button,
  Card,
  Chip,
  FadeIn,
  Field,
  IconButton,
  MoneyInput,
  ScreenHeader,
  Segmented,
  SheetModal,
  Switch,
  cx,
} from '@/ui/components';
import { useTheme } from '@/ui/theme';

interface WalletsDataScreenProps {
  wallets: WalletWithBalance[];
  categories: CategoryWithMeta[];
  lastBackupAt: string;
  refreshing: boolean;
  onRefresh: () => void | Promise<void>;
  backupFocusTick?: number;
}

const WALLET_TYPES: WalletType[] = ['cash', 'bank', 'ewallet', 'savings', 'credit', 'paylater'];
const CATEGORY_COLORS = [
  '#0F5C4D',
  '#1B5E8A',
  '#A84A2F',
  '#63408C',
  '#B84A62',
  '#B07B18',
  '#5C6B73',
];

export function WalletsDataScreen({
  wallets,
  categories,
  lastBackupAt,
  refreshing,
  onRefresh,
  backupFocusTick = 0,
}: WalletsDataScreenProps) {
  const { theme, reducedMotion, hideAmounts } = useTheme();
  const { toast, confirm } = useFeedback();

  const backupSectionRef = useRef<HTMLDivElement>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const [backupHighlighted, setBackupHighlighted] = useState(false);

  // Wallet modal state
  const [walletModal, setWalletModal] = useState(false);
  const [editingWalletId, setEditingWalletId] = useState<string | null>(null);
  const [wName, setWName] = useState('');
  const [wType, setWType] = useState<WalletType>('ewallet');
  const [wInitial, setWInitial] = useState('');
  const [wIncludeSafe, setWIncludeSafe] = useState(true);
  const [savingWallet, setSavingWallet] = useState(false);

  // Reconcile modal
  const [recWallet, setRecWallet] = useState<WalletWithBalance | null>(null);
  const [recActual, setRecActual] = useState('');
  const [reconciling, setReconciling] = useState(false);

  // Category modal
  const [catModal, setCatModal] = useState(false);
  const [cName, setCName] = useState('');
  const [cType, setCType] = useState<CategoryType>('expense');
  const [cColor, setCColor] = useState(CATEGORY_COLORS[0]);
  const [cParentId, setCParentId] = useState<string | null>(null);
  const [savingCategory, setSavingCategory] = useState(false);

  // Category list actions / edit
  const [catTab, setCatTab] = useState<CategoryType>('expense');
  const [catAction, setCatAction] = useState<CategoryWithMeta | null>(null);
  const [catEditModal, setCatEditModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryWithMeta | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState(CATEGORY_COLORS[0]);
  const [editParentId, setEditParentId] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Data section
  const [dataBusy, setDataBusy] = useState<'sample' | 'clear' | null>(null);

  const activeWallets = useMemo(() => wallets.filter((w) => w.is_archived === 0), [wallets]);
  const archivedWallets = useMemo(() => wallets.filter((w) => w.is_archived === 1), [wallets]);
  const activeCategories = useMemo(
    () => categories.filter((c) => c.is_archived === 0),
    [categories]
  );
  const archivedCategories = useMemo(
    () => categories.filter((c) => c.is_archived === 1),
    [categories]
  );
  const parentCandidates = useMemo(
    () => activeCategories.filter((c) => c.type === cType && !c.parent_id),
    [activeCategories, cType]
  );
  const visibleCategories = useMemo(
    () => activeCategories.filter((c) => c.type === catTab),
    [activeCategories, catTab]
  );
  const editParentCandidates = useMemo(
    () =>
      activeCategories.filter(
        (c) =>
          c.type === editingCategory?.type &&
          !c.parent_id &&
          c.id !== editingCategory?.id
      ),
    [activeCategories, editingCategory]
  );

  useEffect(() => {
    if (!backupFocusTick) return;
    const el = backupSectionRef.current;
    if (el) {
      el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
    setBackupHighlighted(true);
    if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setBackupHighlighted(false), 2200);
  }, [backupFocusTick, reducedMotion]);

  useEffect(
    () => () => {
      if (highlightTimerRef.current !== null) window.clearTimeout(highlightTimerRef.current);
    },
    []
  );

  const showError = (title: string, err: unknown, fallback: string) => {
    toast(err instanceof Error ? err.message : fallback, { title, variant: 'error' });
  };

  // -------------------------------------------------------------------------
  // Wallets
  // -------------------------------------------------------------------------
  const openAddWallet = (w?: WalletWithBalance) => {
    if (w) {
      setEditingWalletId(w.id);
      setWName(w.name);
      setWType(w.type);
      setWInitial(formatThousandInput(String(w.initial_balance), true));
      setWIncludeSafe(w.include_in_safe_to_spend === 1);
    } else {
      setEditingWalletId(null);
      setWName('');
      setWType('ewallet');
      setWInitial('0');
      setWIncludeSafe(true);
    }
    setWalletModal(true);
  };

  const handleSaveWallet = async (event?: FormEvent) => {
    event?.preventDefault();
    try {
      setSavingWallet(true);
      const payload = {
        name: wName,
        type: wType,
        initial_balance: parseIntegerInput(wInitial),
        include_in_safe_to_spend: wIncludeSafe,
      };
      if (editingWalletId) await updateWallet(editingWalletId, payload);
      else await createWallet(payload);
      setWalletModal(false);
      await onRefresh();
      toast(editingWalletId ? 'Dompet diperbarui.' : 'Dompet baru ditambahkan.');
    } catch (err) {
      showError('Gagal', err, 'Periksa data dompet.');
    } finally {
      setSavingWallet(false);
    }
  };

  const handleDeleteWallet = async (w: WalletWithBalance) => {
    const hasTx = w.tx_count > 0;
    const ok = await confirm({
      title: hasTx ? 'Arsipkan Dompet' : 'Hapus Dompet',
      message: hasTx
        ? `"${w.name}" sudah memiliki ${w.tx_count} transaksi sehingga akan diarsipkan. Riwayat transaksi tetap aman.`
        : `Hapus dompet "${w.name}" secara permanen?`,
      confirmLabel: hasTx ? 'Arsipkan' : 'Hapus',
      destructive: true,
    });
    if (!ok) return;
    try {
      const result = await archiveOrDeleteWallet(w.id);
      await onRefresh();
      toast(result === 'archived' ? `Dompet "${w.name}" diarsipkan.` : `Dompet "${w.name}" dihapus.`);
    } catch (err) {
      showError('Gagal', err, 'Gagal menghapus dompet.');
    }
  };

  const handleRestoreWallet = async (w: WalletWithBalance) => {
    try {
      await restoreWallet(w.id);
      await onRefresh();
      toast(`Dompet "${w.name}" dipulihkan.`);
    } catch (err) {
      showError('Gagal', err, 'Gagal memulihkan dompet.');
    }
  };

  const openReconcile = (w: WalletWithBalance) => {
    setRecWallet(w);
    setRecActual(formatThousandInput(String(w.current_balance), true));
  };

  const handleReconcile = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!recWallet) return;
    try {
      setReconciling(true);
      await reconcileWalletBalance({
        wallet_id: recWallet.id,
        actual_balance: parseIntegerInput(recActual),
      });
      const name = recWallet.name;
      setRecWallet(null);
      await onRefresh();
      toast(`Transaksi penyesuaian saldo ${name} berhasil dicatat.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyesuaikan saldo.';
      const same = msg.includes('sudah sama');
      toast(msg, {
        title: same ? 'Saldo Sudah Cocok' : 'Gagal Menyesuaikan',
        variant: same ? 'warning' : 'error',
      });
    } finally {
      setReconciling(false);
    }
  };

  // -------------------------------------------------------------------------
  // Categories
  // -------------------------------------------------------------------------
  const openAddCategory = () => {
    setCName('');
    setCType('expense');
    setCColor(CATEGORY_COLORS[0]);
    setCParentId(null);
    setCatModal(true);
  };

  const handleSaveCategory = async (event?: FormEvent) => {
    event?.preventDefault();
    try {
      setSavingCategory(true);
      await createCategory({
        name: cName,
        type: cType,
        icon: cType === 'income' ? 'cash-outline' : 'pricetag-outline',
        color: cColor,
        parent_id: cParentId,
      });
      setCatModal(false);
      await onRefresh();
      toast('Kategori ditambahkan.');
    } catch (err) {
      showError('Gagal', err, 'Periksa nama kategori.');
    } finally {
      setSavingCategory(false);
    }
  };

  const openEditCategory = (c: CategoryWithMeta) => {
    setCatAction(null);
    setEditingCategory(c);
    setEditName(c.name);
    setEditColor(c.color);
    setEditParentId(c.parent_id ?? null);
    setCatEditModal(true);
  };

  const handleSaveEditCategory = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!editingCategory) return;
    try {
      setSavingEdit(true);
      await updateCategory(editingCategory.id, {
        name: editName,
        icon: editingCategory.icon,
        color: editColor,
        parent_id: editParentId,
      });
      setCatEditModal(false);
      setEditingCategory(null);
      await onRefresh();
      toast('Kategori diperbarui.');
    } catch (err) {
      showError('Gagal', err, 'Periksa nama kategori.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteCategory = async (c: CategoryWithMeta) => {
    const label = c.parent_name ? `${c.parent_name} / ${c.name}` : c.name;
    const ok = await confirm({
      title: 'Arsipkan / Hapus Kategori',
      message: `Arsipkan atau hapus kategori "${label}"? Kategori yang masih dipakai transaksi atau punya sub-kategori aktif akan diarsipkan.`,
      confirmLabel: 'Lanjut',
      destructive: true,
    });
    if (!ok) return;
    try {
      const result = await archiveOrDeleteCategory(c.id);
      await onRefresh();
      toast(
        result === 'archived'
          ? `Kategori "${label}" diarsipkan.`
          : `Kategori "${label}" dihapus.`
      );
    } catch (err) {
      showError('Gagal', err, 'Gagal menghapus kategori.');
    }
  };

  const handleRestoreCategory = async (c: CategoryWithMeta) => {
    const label = c.parent_name ? `${c.parent_name} / ${c.name}` : c.name;
    try {
      await restoreCategory(c.id);
      await onRefresh();
      toast(`Kategori "${label}" dipulihkan.`);
    } catch (err) {
      showError('Gagal', err, 'Gagal memulihkan kategori.');
    }
  };

  // -------------------------------------------------------------------------
  // Data section
  // -------------------------------------------------------------------------
  const handleLoadSample = async () => {
    if (dataBusy) return;
    const ok = await confirm({
      title: 'Muat Data Contoh',
      message:
        'Data keuangan saat ini akan diganti dengan data contoh realistis: 4 dompet, ratusan transaksi, anggaran, target tabungan, dan jadwal rutin. Lanjutkan?',
      confirmLabel: 'Muat Data Contoh',
      destructive: true,
    });
    if (!ok) return;
    try {
      setDataBusy('sample');
      const summary = await loadSampleData();
      await onRefresh();
      toast(
        `${summary.transactions} transaksi, ${summary.wallets} dompet, ${summary.budgets} anggaran, ${summary.savingsGoals} target, ${summary.recurringRules} jadwal rutin.`,
        { title: 'Data Contoh Siap' }
      );
    } catch (err) {
      showError('Gagal Memuat Data Contoh', err, 'Gagal memuat data contoh.');
    } finally {
      setDataBusy(null);
    }
  };

  const handleClearAll = async () => {
    if (dataBusy) return;
    const ok = await confirm({
      title: 'Hapus Semua Data',
      message:
        'Semua dompet, transaksi, anggaran, target tabungan, jadwal rutin, dan kategori khusus akan dihapus permanen dari browser ini. Data kembali ke kondisi awal (dompet Tunai kosong + kategori bawaan). Tindakan ini tidak bisa dibatalkan.',
      confirmLabel: 'Ya, Hapus Semua',
      destructive: true,
    });
    if (!ok) return;
    try {
      setDataBusy('clear');
      await clearAllFinancialData();
      await onRefresh();
      toast('Semua data keuangan dihapus. MoneyFlow kembali ke kondisi awal.', {
        title: 'Data Dihapus',
      });
    } catch (err) {
      showError('Gagal Menghapus Data', err, 'Gagal menghapus data.');
    } finally {
      setDataBusy(null);
    }
  };

  return (
    <div className="screen screen-wallets">
      <ScreenHeader title="Dompet & Data" subtitle="Kelola dompet, kategori, dan backup" />

      {refreshing ? <div className="refresh-line" role="status">Memuat ulang data...</div> : null}

      {/* Wallets Section */}
      <section className="section-block" aria-labelledby="wallets-section-title">
        <div className="section-top">
          <h2 id="wallets-section-title" className="section-title">
            Dompet ({activeWallets.length})
          </h2>
          <button type="button" className="link-btn" onClick={() => openAddWallet()}>
            <Plus size={17} aria-hidden="true" />
            <span>Tambah</span>
          </button>
        </div>

        {activeWallets.length === 0 ? (
          <Card className="empty-card">
            <p className="empty-line">Belum ada dompet aktif. Tambahkan dompet untuk mulai mencatat.</p>
          </Card>
        ) : (
          <div className="wallet-grid">
            {activeWallets.map((w) => (
              <Card key={w.id} className="wallet-card">
                <div className="wallet-top">
                  <span className="icon-box" aria-hidden="true">
                    <DynamicIcon
                      name={WALLET_TYPE_ICONS[w.type] || 'wallet-outline'}
                      size={20}
                    />
                  </span>
                  <div className="wallet-info">
                    <h3 className="wallet-name">{w.name}</h3>
                    <p className="wallet-meta">
                      {WALLET_TYPE_LABELS[w.type]}
                      {w.include_in_safe_to_spend === 1 ? '' : ' · Di luar Safe-to-Spend'}
                    </p>
                  </div>
                  <span
                    className="wallet-bal num"
                    style={{ color: w.current_balance < 0 ? theme.expense : theme.text }}
                  >
                    {formatRupiahDisplay(w.current_balance, hideAmounts)}
                  </span>
                </div>

                <div className="wallet-actions">
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => openReconcile(w)}
                  >
                    Sesuaikan
                  </button>
                  <button type="button" className="mini-btn" onClick={() => openAddWallet(w)}>
                    <Pencil size={13} aria-hidden="true" />
                    Edit
                  </button>
                  <IconButton
                    label={`Arsipkan atau hapus dompet ${w.name}`}
                    size="sm"
                    onClick={() => void handleDeleteWallet(w)}
                    className="icon-action"
                  >
                    <Archive size={17} aria-hidden="true" />
                  </IconButton>
                </div>
              </Card>
            ))}
          </div>
        )}

        {archivedWallets.length > 0 ? (
          <details className="archived-box">
            <summary className="archived-summary">
              Dompet diarsipkan ({archivedWallets.length})
            </summary>
            <ul className="archived-list">
              {archivedWallets.map((w) => (
                <li key={w.id} className="archived-row">
                  <span className="archived-name">
                    {w.name}
                    <span className="archived-meta">
                      {' '}
                      · {WALLET_TYPE_LABELS[w.type]} ·{' '}
                      {formatRupiahDisplay(w.current_balance, hideAmounts)}
                    </span>
                  </span>
                  <Button
                    label="Pulihkan"
                    variant="soft"
                    size="sm"
                    capsule
                    onClick={() => void handleRestoreWallet(w)}
                  />
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      {/* Categories Section */}
      <section className="section-block" aria-labelledby="categories-section-title">
        <div className="section-top">
          <h2 id="categories-section-title" className="section-title">
            Kategori ({activeCategories.length})
          </h2>
          <button type="button" className="link-btn" onClick={openAddCategory}>
            <Plus size={17} aria-hidden="true" />
            <span>Tambah</span>
          </button>
        </div>

        <div className="cat-tab-row">
          <Segmented
            options={[
              { value: 'expense', label: 'Keluar' },
              { value: 'income', label: 'Masuk' },
            ]}
            value={catTab}
            onChange={setCatTab}
            ariaLabel="Filter tipe kategori"
          />
        </div>

        <Card className="cat-list-card">
          {visibleCategories.length === 0 ? (
            <p className="empty-line">Belum ada kategori aktif untuk tipe ini.</p>
          ) : (
            visibleCategories.map((c) => {
              const label = c.parent_name ? `${c.parent_name} / ${c.name}` : c.name;
              return (
                <button
                  key={c.id}
                  type="button"
                  className="cat-row"
                  aria-label={`Kelola kategori ${label}`}
                  onClick={() => setCatAction(c)}
                >
                  <span className="cat-left">
                    <span
                      className="cat-icon"
                      style={{ backgroundColor: `${c.color}1F`, color: c.color }}
                      aria-hidden="true"
                    >
                      <DynamicIcon name={c.icon} size={18} />
                    </span>
                    <span className="cat-label">{label}</span>
                    <span className="cat-type-tag">{c.type === 'income' ? 'Masuk' : 'Keluar'}</span>
                  </span>
                  <ChevronRight size={16} className="cat-chevron" aria-hidden="true" />
                </button>
              );
            })
          )}
        </Card>

        {archivedCategories.length > 0 ? (
          <details className="archived-box">
            <summary className="archived-summary">
              Kategori diarsipkan ({archivedCategories.length})
            </summary>
            <ul className="archived-list">
              {archivedCategories.map((c) => (
                <li key={c.id} className="archived-row">
                  <span className="archived-name">
                    {c.parent_name ? `${c.parent_name} / ${c.name}` : c.name}
                    <span className="archived-meta"> · {c.type === 'income' ? 'Masuk' : 'Keluar'}</span>
                  </span>
                  <Button
                    label="Pulihkan"
                    variant="soft"
                    size="sm"
                    capsule
                    onClick={() => void handleRestoreCategory(c)}
                  />
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      {/* Backup Panel */}
      <section
        ref={backupSectionRef}
        id="backup-panel"
        className={cx('section-block backup-section', backupHighlighted && 'is-highlighted')}
        aria-label="Backup dan restore"
      >
        <BackupPanel lastBackupAt={lastBackupAt} onChanged={onRefresh} />
      </section>

      {/* Data Section */}
      <section className="section-block" id="data-panel" aria-labelledby="data-section-title">
        <div className="section-top">
          <h2 id="data-section-title" className="section-title">
            Data
          </h2>
        </div>
        <FadeIn delay={20}>
          <Card className="data-card">
            <div className="data-header">
              <span className="data-header-icon" aria-hidden="true">
                <Database size={19} />
              </span>
              <div>
                <h3 className="data-title">Kelola Isi Database Lokal</h3>
                <p className="data-sub">
                  Muat data contoh untuk mencoba semua fitur, atau kosongkan kembali ke kondisi
                  awal. Keduanya hanya berjalan saat kamu menekan tombol dan mengonfirmasi.
                </p>
              </div>
            </div>

            <div className="data-actions">
              <div className="data-action">
                <div className="data-action-text">
                  <p className="data-action-title">
                    <Sparkles size={15} aria-hidden="true" />
                    Muat data contoh
                  </p>
                  <p className="data-action-desc">
                    Mengisi dompet, transaksi, anggaran, target tabungan, dan jadwal rutin
                    realistis. Data saat ini akan diganti.
                  </p>
                </div>
                <Button
                  label="Muat Data Contoh"
                  variant="soft"
                  capsule
                  icon={<Sparkles size={15} />}
                  loading={dataBusy === 'sample'}
                  disabled={dataBusy !== null}
                  onClick={() => void handleLoadSample()}
                />
              </div>

              <div className="data-action is-danger">
                <div className="data-action-text">
                  <p className="data-action-title">
                    <Trash2 size={15} aria-hidden="true" />
                    Hapus semua data
                  </p>
                  <p className="data-action-desc">
                    Menghapus seluruh data keuangan dan mengembalikannya ke kondisi awal: dompet
                    Tunai kosong dan kategori bawaan saja.
                  </p>
                </div>
                <Button
                  label="Hapus Semua Data"
                  variant="danger-outline"
                  capsule
                  icon={<Trash2 size={15} />}
                  loading={dataBusy === 'clear'}
                  disabled={dataBusy !== null}
                  onClick={() => void handleClearAll()}
                />
              </div>
            </div>
          </Card>
        </FadeIn>
      </section>

      {/* Wallet Modal */}
      <SheetModal
        visible={walletModal}
        onClose={() => setWalletModal(false)}
        title={editingWalletId ? 'Edit Dompet' : 'Dompet Baru'}
      >
        <form className="form-stack" onSubmit={(event) => void handleSaveWallet(event)}>
          <Field label="Nama Dompet" htmlFor="wallet-name">
            <input
              id="wallet-name"
              className="text-input"
              value={wName}
              onChange={(event) => setWName(event.target.value)}
              placeholder="Contoh: BCA, GoPay, Kantong Darurat"
              autoComplete="off"
            />
          </Field>
          <Field label="Tipe Dompet">
            <div className="chip-row" role="group" aria-label="Tipe dompet">
              {WALLET_TYPES.map((t) => (
                <Chip
                  key={t}
                  label={WALLET_TYPE_LABELS[t]}
                  active={wType === t}
                  onClick={() => setWType(t)}
                />
              ))}
            </div>
          </Field>
          <Field label="Saldo Awal (Rp)" htmlFor="wallet-initial">
            <MoneyInput
              id="wallet-initial"
              value={wInitial}
              onChangeValue={setWInitial}
              allowNegative
              placeholder="0"
            />
          </Field>
          <div className="switch-row">
            <div>
              <p className="switch-row-title">Hitung ke Safe-to-Spend harian</p>
              <p className="switch-row-sub">Nonaktifkan untuk dompet yang tidak ingin dihitung.</p>
            </div>
            <Switch
              checked={wIncludeSafe}
              onChange={setWIncludeSafe}
              label="Hitung ke Safe-to-Spend harian"
            />
          </div>
          <Button
            type="submit"
            label="Simpan Dompet"
            capsule
            block
            loading={savingWallet}
            className="modal-submit"
          />
        </form>
      </SheetModal>

      {/* Reconcile Modal */}
      <SheetModal
        visible={!!recWallet}
        onClose={() => setRecWallet(null)}
        title={`Sesuaikan Saldo: ${recWallet?.name || ''}`}
      >
        <form className="form-stack" onSubmit={(event) => void handleReconcile(event)}>
          <p className="sheet-lead">
            Saldo tercatat di aplikasi:{' '}
            <strong className="num">
              {recWallet
                ? formatRupiahDisplay(recWallet.current_balance, hideAmounts)
                : formatRupiahDisplay(0, hideAmounts)}
            </strong>
          </p>
          <Field
            label="Saldo Asli Saat Ini (Rp)"
            htmlFor="reconcile-actual"
            hint="Selisih antara saldo asli dan saldo aplikasi dicatat sebagai transaksi penyesuaian."
          >
            <MoneyInput
              id="reconcile-actual"
              value={recActual}
              onChangeValue={setRecActual}
              allowNegative
              placeholder="0"
            />
          </Field>
          <Button
            type="submit"
            label="Simpan Penyesuaian"
            capsule
            block
            loading={reconciling}
            className="modal-submit"
          />
        </form>
      </SheetModal>

      {/* Category Modal */}
      <SheetModal
        visible={catModal}
        onClose={() => setCatModal(false)}
        title="Tambah Kategori / Sub-kategori"
      >
        <form className="form-stack" onSubmit={(event) => void handleSaveCategory(event)}>
          <Field label="Jenis Kategori">
            <div className="chip-row" role="group" aria-label="Jenis kategori">
              <Chip
                label="Pengeluaran"
                active={cType === 'expense'}
                color={theme.expense}
                onClick={() => {
                  setCType('expense');
                  setCParentId(null);
                }}
              />
              <Chip
                label="Pemasukan"
                active={cType === 'income'}
                color={theme.income}
                onClick={() => {
                  setCType('income');
                  setCParentId(null);
                }}
              />
            </div>
          </Field>
          <Field label="Nama" htmlFor="category-name">
            <input
              id="category-name"
              className="text-input"
              value={cName}
              onChange={(event) => setCName(event.target.value)}
              placeholder="Contoh: Kopi & Minuman"
              autoComplete="off"
            />
          </Field>
          <Field label="Induk (opsional untuk sub-kategori)">
            <div className="chip-row" role="group" aria-label="Kategori induk">
              <Chip
                label="Kategori Utama"
                active={!cParentId}
                onClick={() => setCParentId(null)}
              />
              {parentCandidates.map((p) => (
                <Chip
                  key={p.id}
                  label={p.name}
                  active={cParentId === p.id}
                  color={p.color}
                  onClick={() => setCParentId(p.id)}
                />
              ))}
            </div>
          </Field>
          <Field label="Warna">
            <div className="color-row" role="group" aria-label="Warna kategori">
              {CATEGORY_COLORS.map((col) => {
                const selected = cColor === col;
                return (
                  <button
                    key={col}
                    type="button"
                    className={cx('color-dot', selected && 'is-selected')}
                    style={{ backgroundColor: col }}
                    aria-label={`Pilih warna ${col}`}
                    aria-pressed={selected}
                    onClick={() => setCColor(col)}
                  >
                    {selected ? <Check size={15} aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
          </Field>
          <Button
            type="submit"
            label="Simpan Kategori"
            capsule
            block
            loading={savingCategory}
            className="modal-submit"
          />
        </form>
      </SheetModal>

      {/* Category Action Modal */}
      <SheetModal
        visible={!!catAction}
        onClose={() => setCatAction(null)}
        title={
          catAction
            ? catAction.parent_name
              ? `${catAction.parent_name} / ${catAction.name}`
              : catAction.name
            : 'Kategori'
        }
      >
        {catAction ? (
          <div className="form-stack">
            <div className="cat-action-preview">
              <span
                className="cat-icon"
                style={{ backgroundColor: `${catAction.color}1F`, color: catAction.color }}
                aria-hidden="true"
              >
                <DynamicIcon name={catAction.icon} size={20} />
              </span>
              <div>
                <p className="cat-action-name">
                  {catAction.parent_name ? `${catAction.parent_name} / ${catAction.name}` : catAction.name}
                </p>
                <p className="cat-action-meta">
                  {catAction.type === 'income' ? 'Kategori pemasukan' : 'Kategori pengeluaran'}
                </p>
              </div>
            </div>
            <div className="cat-action-list">
              <Button
                label="Edit Kategori"
                variant="soft"
                capsule
                block
                icon={<Pencil size={16} />}
                onClick={() => openEditCategory(catAction)}
              />
              <Button
                label="Arsipkan / Hapus"
                variant="danger-outline"
                capsule
                block
                icon={<Trash2 size={16} />}
                onClick={() => {
                  const target = catAction;
                  setCatAction(null);
                  void handleDeleteCategory(target);
                }}
              />
            </div>
          </div>
        ) : null}
      </SheetModal>

      {/* Category Edit Modal */}
      <SheetModal
        visible={catEditModal}
        onClose={() => {
          setCatEditModal(false);
          setEditingCategory(null);
        }}
        title="Edit Kategori"
      >
        <form className="form-stack" onSubmit={(event) => void handleSaveEditCategory(event)}>
          <div className="cat-action-preview">
            <span
              className="cat-icon"
              style={{ backgroundColor: `${editColor}1F`, color: editColor }}
              aria-hidden="true"
            >
              <DynamicIcon name={editingCategory?.icon || 'pricetag-outline'} size={20} />
            </span>
            <div>
              <p className="cat-action-name">{editName || editingCategory?.name || 'Kategori'}</p>
              <p className="cat-action-meta">
                {editingCategory?.type === 'income' ? 'Kategori pemasukan' : 'Kategori pengeluaran'}
              </p>
            </div>
          </div>
          <Field label="Nama" htmlFor="edit-category-name">
            <input
              id="edit-category-name"
              className="text-input"
              value={editName}
              onChange={(event) => setEditName(event.target.value)}
              placeholder="Nama kategori"
              autoComplete="off"
            />
          </Field>
          <Field label="Induk (opsional untuk sub-kategori)">
            <div className="chip-row" role="group" aria-label="Kategori induk">
              <Chip
                label="Kategori Utama"
                active={!editParentId}
                onClick={() => setEditParentId(null)}
              />
              {editParentCandidates.map((p) => (
                <Chip
                  key={p.id}
                  label={p.name}
                  active={editParentId === p.id}
                  color={p.color}
                  onClick={() => setEditParentId(p.id)}
                />
              ))}
            </div>
          </Field>
          <Field label="Warna">
            <div className="color-row" role="group" aria-label="Warna kategori">
              {CATEGORY_COLORS.map((col) => {
                const selected = editColor === col;
                return (
                  <button
                    key={col}
                    type="button"
                    className={cx('color-dot', selected && 'is-selected')}
                    style={{ backgroundColor: col }}
                    aria-label={`Pilih warna ${col}`}
                    aria-pressed={selected}
                    onClick={() => setEditColor(col)}
                  >
                    {selected ? <Check size={15} aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
          </Field>
          <Button
            type="submit"
            label="Simpan Perubahan"
            capsule
            block
            loading={savingEdit}
            className="modal-submit"
          />
        </form>
      </SheetModal>
    </div>
  );
}
