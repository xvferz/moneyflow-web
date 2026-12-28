import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CircleDollarSign, FileText, Trash2 } from 'lucide-react';
import type {
  CategoryWithMeta,
  TransactionDetailed,
  TransactionType,
  WalletWithBalance,
} from '@/core/models';
import {
  deleteTransaction,
  reconcileWalletBalance,
  saveTransaction,
} from '@/core/db/repositories';
import {
  formatRupiahDisplay,
  formatThousandInput,
  parseUnsignedIntegerInput,
  safeParseTags,
  toIsoDateTime,
} from '@/core/utils/format';
import { parseQuickEntry } from '@/core/utils/quickParser';
import { useFeedback } from '@/ui/feedback';
import {
  Button,
  Chip,
  DateTimeInput,
  Field,
  MoneyInput,
  SheetModal,
  cx,
} from '@/ui/components';
import { useTheme } from '@/ui/theme';

interface QuickAddModalProps {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  wallets: WalletWithBalance[];
  categories: CategoryWithMeta[];
  editingTx?: TransactionDetailed | null;
  initialMode?: 'tap' | 'text';
  initialType?: TransactionType;
  initialWalletId?: string | null;
}

interface SubmitValues {
  type: TransactionType;
  amount: number;
  adminFee: number;
  wId: string;
  twId: string;
  cId: string | null;
  txNote: string;
  tags: string[];
  date: string;
}

export function QuickAddModal({
  visible,
  onClose,
  onSaved,
  wallets,
  categories,
  editingTx,
  initialMode = 'tap',
  initialType = 'expense',
  initialWalletId,
}: QuickAddModalProps) {
  const { theme, hideAmounts } = useTheme();
  const { confirm } = useFeedback();

  const activeWallets = useMemo(() => wallets.filter((w) => w.is_archived === 0), [wallets]);
  const activeCategories = useMemo(() => categories.filter((c) => c.is_archived === 0), [categories]);

  const [mode, setMode] = useState<'tap' | 'text'>(initialMode);
  const [txType, setTxType] = useState<TransactionType>(initialType);
  const [amountRaw, setAmountRaw] = useState('');
  const [adminFeeRaw, setAdminFeeRaw] = useState('');
  const [walletId, setWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [dateStr, setDateStr] = useState(toIsoDateTime());
  const [dateValid, setDateValid] = useState(true);
  const [quickText, setQuickText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setErrorMsg(null);
    setDateValid(true);
    setSaving(false);
    setDeleting(false);

    if (editingTx) {
      setMode('tap');
      setTxType(editingTx.type);
      setAmountRaw(
        editingTx.type === 'adjustment'
          ? formatThousandInput(String(editingTx.amount), true)
          : formatThousandInput(String(Math.abs(editingTx.amount)))
      );
      setAdminFeeRaw(editingTx.admin_fee > 0 ? formatThousandInput(String(editingTx.admin_fee)) : '');
      setWalletId(editingTx.wallet_id);
      setToWalletId(editingTx.to_wallet_id || '');
      setCategoryId(editingTx.category_id);
      setNote(editingTx.note);
      setTagsRaw(safeParseTags(editingTx.tags).join(', '));
      setDateStr(editingTx.date);
      setQuickText('');
    } else {
      setMode(initialMode);
      setTxType(initialType);
      setAmountRaw('');
      setAdminFeeRaw('');
      const defaultWallet = initialWalletId || activeWallets[0]?.id || '';
      setWalletId(defaultWallet);
      const secondWallet = activeWallets.find((w) => w.id !== defaultWallet);
      setToWalletId(secondWallet?.id || '');
      const firstCat = activeCategories.find(
        (c) => c.type === (initialType === 'income' ? 'income' : 'expense')
      );
      setCategoryId(firstCat?.id || null);
      setNote('');
      setTagsRaw('');
      setDateStr(toIsoDateTime());
      setQuickText('');
    }
    // Only re-initialize when the modal opens or the edited transaction changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, editingTx, initialMode, initialType, initialWalletId]);

  const parsedPreview = useMemo(
    () => parseQuickEntry(quickText, activeWallets, activeCategories),
    [quickText, activeWallets, activeCategories]
  );

  const filteredCategories = useMemo(() => {
    const targetType = txType === 'income' ? 'income' : 'expense';
    return activeCategories.filter((c) => c.type === targetType);
  }, [activeCategories, txType]);

  const selectedWallet = useMemo(
    () => activeWallets.find((w) => w.id === walletId),
    [activeWallets, walletId]
  );

  const adjustmentDiff = useMemo(() => {
    if (txType !== 'adjustment' || editingTx || !selectedWallet) return 0;
    const actual = parseUnsignedIntegerInput(amountRaw);
    return actual - selectedWallet.current_balance;
  }, [txType, editingTx, selectedWallet, amountRaw]);

  const submitValues = async (params: SubmitValues) => {
    try {
      setSaving(true);
      setErrorMsg(null);

      if (params.type === 'adjustment' && !editingTx) {
        await reconcileWalletBalance({
          wallet_id: params.wId,
          actual_balance: params.amount,
          note: params.txNote,
        });
      } else {
        await saveTransaction({
          id: editingTx?.id,
          type: params.type,
          amount: params.amount,
          admin_fee: params.adminFee,
          wallet_id: params.wId,
          to_wallet_id: params.type === 'transfer' ? params.twId : null,
          category_id: params.type === 'income' || params.type === 'expense' ? params.cId : null,
          date: params.date,
          note: params.txNote,
          tags: params.tags,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan transaksi.');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyQuickText = (saveImmediately: boolean) => {
    if (parsedPreview.amount <= 0) {
      setErrorMsg('Nominal tidak terbaca. Contoh: "kopi 25rb gopay" atau "gaji 5jt bca".');
      return;
    }
    setErrorMsg(null);
    setTxType(parsedPreview.type);
    setAmountRaw(formatThousandInput(String(parsedPreview.amount)));
    setAdminFeeRaw(
      parsedPreview.adminFee > 0 ? formatThousandInput(String(parsedPreview.adminFee)) : ''
    );
    const nextWalletId = parsedPreview.walletId || walletId;
    const nextToWalletId = parsedPreview.toWalletId || toWalletId;
    if (parsedPreview.walletId) setWalletId(parsedPreview.walletId);
    if (parsedPreview.toWalletId) setToWalletId(parsedPreview.toWalletId);
    if (parsedPreview.categoryId) setCategoryId(parsedPreview.categoryId);
    setNote(parsedPreview.note);
    setTagsRaw(parsedPreview.tags.join(', '));

    if (saveImmediately) {
      void submitValues({
        type: parsedPreview.type,
        amount: parsedPreview.amount,
        adminFee: parsedPreview.adminFee,
        wId: nextWalletId,
        twId: nextToWalletId,
        cId: parsedPreview.categoryId,
        txNote: parsedPreview.note,
        tags: parsedPreview.tags,
        date: toIsoDateTime(),
      });
    } else {
      setMode('tap');
    }
  };

  const handleSelectType = (next: TransactionType) => {
    setTxType(next);
    setErrorMsg(null);
    if (next === 'income' || next === 'expense') {
      const current = activeCategories.find((c) => c.id === categoryId);
      if (!current || current.type !== next) {
        const first = activeCategories.find((c) => c.type === next);
        setCategoryId(first?.id || null);
      }
    }
  };

  const handleSave = (event?: FormEvent) => {
    event?.preventDefault();
    if (saving) return;
    const isEditingAdjustment = txType === 'adjustment' && !!editingTx;
    const numericAmount = isEditingAdjustment
      ? Number.parseInt(amountRaw.replace(/[^0-9-]/g, ''), 10) || 0
      : parseUnsignedIntegerInput(amountRaw);
    const adminFee = txType === 'transfer' ? parseUnsignedIntegerInput(adminFeeRaw) : 0;
    const tags = tagsRaw
      .split(',')
      .map((s) => s.trim().replace(/^#/, ''))
      .filter((s) => s.length > 0);

    if (txType === 'transfer' && walletId === toWalletId) {
      setErrorMsg('Dompet asal dan tujuan tidak boleh sama.');
      return;
    }
    if (txType === 'transfer' && !toWalletId) {
      setErrorMsg('Pilih dompet tujuan transfer.');
      return;
    }
    if (txType === 'adjustment' && !editingTx && amountRaw.trim() === '') {
      setErrorMsg('Masukkan saldo asli saat ini pada dompet yang dipilih.');
      return;
    }
    if (!dateValid) {
      setErrorMsg('Tanggal atau jam tidak valid. Gunakan format DD/MM/YYYY dan HH:mm.');
      return;
    }
    if (txType !== 'adjustment' && numericAmount <= 0) {
      setErrorMsg('Masukkan nominal lebih dari Rp0.');
      return;
    }
    if (txType !== 'adjustment' && !walletId) {
      setErrorMsg('Pilih dompet terlebih dahulu.');
      return;
    }

    void submitValues({
      type: txType,
      amount: numericAmount,
      adminFee,
      wId: walletId,
      twId: toWalletId,
      cId: categoryId,
      txNote: note,
      tags,
      date: dateStr || toIsoDateTime(),
    });
  };

  const handleDelete = async () => {
    if (!editingTx || deleting) return;
    const ok = await confirm({
      title: 'Hapus Transaksi',
      message: 'Transaksi ini akan dihapus dan saldo dompet akan dihitung ulang otomatis.',
      confirmLabel: 'Hapus',
      destructive: true,
    });
    if (!ok) return;
    try {
      setDeleting(true);
      await deleteTransaction(editingTx.id);
      onSaved();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus.');
    } finally {
      setDeleting(false);
    }
  };

  const previewWalletName =
    activeWallets.find((w) => w.id === parsedPreview.walletId)?.name || 'Belum dipilih';
  const previewToWalletName =
    activeWallets.find((w) => w.id === parsedPreview.toWalletId)?.name || 'Belum dipilih';
  const previewCategoryName =
    activeCategories.find((c) => c.id === parsedPreview.categoryId)?.name || 'Lainnya';

  const isEditing = Boolean(editingTx);

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title={editingTx ? 'Edit Transaksi' : 'Catat Cepat'}
      size="lg"
    >
      {!editingTx ? (
        <div className="quick-mode-switch" role="tablist" aria-label="Cara mencatat transaksi">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'tap'}
            className={cx('quick-mode-btn', mode === 'tap' && 'is-active')}
            onClick={() => setMode('tap')}
          >
            <CircleDollarSign size={16} aria-hidden="true" />
            Ketuk Cepat
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'text'}
            className={cx('quick-mode-btn', mode === 'text' && 'is-active')}
            onClick={() => setMode('text')}
          >
            <FileText size={16} aria-hidden="true" />
            Teks Cepat
          </button>
        </div>
      ) : null}

      {mode === 'text' && !editingTx ? (
        <div className="quick-text-mode">
          <Field
            label="Ketik transaksi secara natural (diproses offline)"
            htmlFor="quick-text-input"
            hint={
              <>
                Format lain: &quot;gaji 5jt bca&quot;, &quot;transfer 200rb bca ke gopay admin
                2500&quot;
              </>
            }
          >
            <input
              id="quick-text-input"
              className="text-input quick-text-input"
              value={quickText}
              onChange={(event) => {
                setQuickText(event.target.value);
                setErrorMsg(null);
              }}
              placeholder="Contoh: kopi 25rb tunai #kerja"
              autoComplete="off"
              autoFocus
            />
          </Field>

          {quickText.trim().length > 0 ? (
            <div className="quick-preview" aria-live="polite">
              <p className="quick-preview-title">Pratinjau Terdeteksi</p>
              <div className="quick-preview-row">
                <span>Tipe</span>
                <strong>
                  {parsedPreview.type === 'expense'
                    ? 'Pengeluaran'
                    : parsedPreview.type === 'income'
                      ? 'Pemasukan'
                      : 'Transfer'}
                </strong>
              </div>
              <div className="quick-preview-row">
                <span>Nominal</span>
                <strong style={{ color: theme.primary }}>
                  {formatRupiahDisplay(parsedPreview.amount, hideAmounts)}
                </strong>
              </div>
              <div className="quick-preview-row">
                <span>{parsedPreview.type === 'transfer' ? 'Dari / Ke' : 'Dompet'}</span>
                <strong>
                  {parsedPreview.type === 'transfer'
                    ? `${previewWalletName} → ${previewToWalletName}`
                    : previewWalletName}
                </strong>
              </div>
              {parsedPreview.type !== 'transfer' ? (
                <div className="quick-preview-row">
                  <span>Kategori</span>
                  <strong>{previewCategoryName}</strong>
                </div>
              ) : parsedPreview.adminFee > 0 ? (
                <div className="quick-preview-row">
                  <span>Biaya Admin</span>
                  <strong style={{ color: theme.expense }}>
                    {formatRupiahDisplay(parsedPreview.adminFee, hideAmounts)}
                  </strong>
                </div>
              ) : null}
              {parsedPreview.tags.length > 0 ? (
                <div className="quick-preview-row">
                  <span>Tag</span>
                  <strong>{parsedPreview.tags.map((t) => `#${t}`).join(' ')}</strong>
                </div>
              ) : null}
            </div>
          ) : null}

          {errorMsg ? (
            <p className="form-error" role="alert">
              {errorMsg}
            </p>
          ) : null}

          <div className="quick-dual-actions">
            <Button
              label="Ubah Dulu"
              variant="outline"
              onClick={() => handleApplyQuickText(false)}
              className="quick-flex-btn"
            />
            <Button
              label="Simpan Langsung"
              loading={saving}
              onClick={() => handleApplyQuickText(true)}
              className="quick-flex-btn"
            />
          </div>
        </div>
      ) : (
        <form className="quick-form" onSubmit={handleSave} noValidate>
          <div className="chip-row" role="group" aria-label="Tipe transaksi">
            <Chip
              label="Keluar"
              active={txType === 'expense'}
              color={theme.expense}
              onClick={() => handleSelectType('expense')}
            />
            <Chip
              label="Masuk"
              active={txType === 'income'}
              color={theme.income}
              onClick={() => handleSelectType('income')}
            />
            <Chip
              label="Transfer"
              active={txType === 'transfer'}
              color={theme.transfer}
              onClick={() => handleSelectType('transfer')}
            />
            <Chip
              label="Penyesuaian"
              active={txType === 'adjustment'}
              color={theme.warning}
              onClick={() => handleSelectType('adjustment')}
            />
          </div>

          <div className="quick-grid">
            <div className="quick-col">
              <Field
                label={txType === 'adjustment' && !editingTx ? 'Saldo Asli Saat Ini' : 'Nominal'}
                htmlFor="quick-amount"
              >
                <MoneyInput
                  id="quick-amount"
                  value={amountRaw}
                  onChangeValue={(value) => {
                    setAmountRaw(value);
                    setErrorMsg(null);
                  }}
                  allowNegative={txType === 'adjustment' && isEditing}
                  placeholder={txType === 'adjustment' && !isEditing ? 'Saldo asli saat ini' : '0'}
                  large
                />
              </Field>

              {txType === 'adjustment' && !editingTx && selectedWallet ? (
                <div className="info-strip info-strip-warning">
                  Saldo aplikasi: {formatRupiahDisplay(selectedWallet.current_balance, hideAmounts)} |
                  Selisih:{' '}
                  {amountRaw
                    ? formatRupiahDisplay(adjustmentDiff, hideAmounts, true)
                    : formatRupiahDisplay(0, hideAmounts, true)}
                </div>
              ) : null}

              <Field label={txType === 'transfer' ? 'Dompet Asal' : 'Dompet'}>
                <div className="chip-row">
                  {activeWallets.map((w) => (
                    <Chip
                      key={w.id}
                      label={w.name}
                      active={walletId === w.id}
                      onClick={() => setWalletId(w.id)}
                    />
                  ))}
                </div>
              </Field>

              {txType === 'transfer' ? (
                <>
                  <Field label="Dompet Tujuan">
                    <div className="chip-row">
                      {activeWallets.map((w) => (
                        <Chip
                          key={w.id}
                          label={w.name}
                          active={toWalletId === w.id}
                          color={theme.transfer}
                          onClick={() => setToWalletId(w.id)}
                        />
                      ))}
                    </div>
                  </Field>

                  <Field
                    label="Biaya Admin (opsional, dicatat di kategori Biaya Admin)"
                    htmlFor="quick-admin-fee"
                  >
                    <MoneyInput
                      id="quick-admin-fee"
                      value={adminFeeRaw}
                      onChangeValue={setAdminFeeRaw}
                      placeholder="0"
                    />
                  </Field>
                </>
              ) : null}

              {txType === 'income' || txType === 'expense' ? (
                <Field label="Kategori">
                  <div className="chip-row">
                    {filteredCategories.length === 0 ? (
                      <span className="helper-text">Belum ada kategori aktif untuk tipe ini.</span>
                    ) : (
                      filteredCategories.map((c) => (
                        <Chip
                          key={c.id}
                          label={c.parent_name ? `${c.parent_name} / ${c.name}` : c.name}
                          active={categoryId === c.id}
                          color={c.color}
                          onClick={() => setCategoryId(c.id)}
                        />
                      ))
                    )}
                  </div>
                </Field>
              ) : null}
            </div>

            <div className="quick-col">
              <Field label="Catatan" htmlFor="quick-note">
                <input
                  id="quick-note"
                  className="text-input"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="Contoh: Makan siang warteg"
                  autoComplete="off"
                />
              </Field>

              <div className="form-two-col quick-meta-row">
                <Field label="Tag (pisah koma)" htmlFor="quick-tags">
                  <input
                    id="quick-tags"
                    className="text-input"
                    value={tagsRaw}
                    onChange={(event) => setTagsRaw(event.target.value)}
                    placeholder="kerja, rutin"
                    autoComplete="off"
                  />
                </Field>
                <Field label="Tanggal & Jam" htmlFor="quick-date">
                  <DateTimeInput
                    id="quick-date"
                    value={dateStr}
                    onChange={(next) => {
                      setDateStr(next);
                      setErrorMsg(null);
                    }}
                    onValidChange={setDateValid}
                  />
                </Field>
              </div>

              {errorMsg ? (
                <p className="form-error" role="alert">
                  {errorMsg}
                </p>
              ) : null}

              <div className="quick-actions">
                {isEditing ? (
                  <Button
                    label="Hapus"
                    variant="danger"
                    icon={<Trash2 size={16} />}
                    loading={deleting}
                    disabled={saving}
                    onClick={() => void handleDelete()}
                    className="quick-delete-btn"
                  />
                ) : null}
                <Button
                  type="submit"
                  label={isEditing ? 'Simpan Perubahan' : 'Simpan'}
                  loading={saving}
                  disabled={deleting}
                  className="quick-save-btn"
                />
              </div>
            </div>
          </div>
        </form>
      )}
    </SheetModal>
  );
}
