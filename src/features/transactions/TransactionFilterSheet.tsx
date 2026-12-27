import { useEffect, useState, type FormEvent } from 'react';
import type { CategoryWithMeta, TransactionFilter, WalletWithBalance } from '@/core/models';
import { formatThousandInput, parseUnsignedIntegerInput } from '@/core/utils/format';
import { Button, Chip, Field, MoneyInput, SheetModal } from '@/ui/components';

interface TransactionFilterSheetProps {
  visible: boolean;
  onClose: () => void;
  filter: TransactionFilter;
  onApply: (next: TransactionFilter) => void;
  wallets: WalletWithBalance[];
  categories: CategoryWithMeta[];
}

export function TransactionFilterSheet({
  visible,
  onClose,
  filter,
  onApply,
  wallets,
  categories,
}: TransactionFilterSheetProps) {
  const [keyword, setKeyword] = useState('');
  const [type, setType] = useState<TransactionFilter['type']>('all');
  const [walletId, setWalletId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [exactRaw, setExactRaw] = useState('');
  const [minRaw, setMinRaw] = useState('');
  const [maxRaw, setMaxRaw] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    if (!visible) return;
    setKeyword(filter.keyword || '');
    setType(filter.type || 'all');
    setWalletId(filter.walletId || null);
    setCategoryId(filter.categoryId || null);
    setExactRaw(filter.exactAmount ? formatThousandInput(String(filter.exactAmount)) : '');
    setMinRaw(filter.minAmount ? formatThousandInput(String(filter.minAmount)) : '');
    setMaxRaw(filter.maxAmount ? formatThousandInput(String(filter.maxAmount)) : '');
    setDateFrom(filter.dateFrom || '');
    setDateTo(filter.dateTo || '');
  }, [visible, filter]);

  const handleReset = () => {
    onApply({ type: 'all' });
    onClose();
  };

  const handleApply = (event?: FormEvent) => {
    event?.preventDefault();
    const exact = parseUnsignedIntegerInput(exactRaw);
    const min = parseUnsignedIntegerInput(minRaw);
    const max = parseUnsignedIntegerInput(maxRaw);
    onApply({
      keyword: keyword.trim() || undefined,
      type: type || 'all',
      walletId: walletId || null,
      categoryId: categoryId || null,
      exactAmount: exact > 0 ? exact : null,
      minAmount: min > 0 ? min : null,
      maxAmount: max > 0 ? max : null,
      dateFrom: dateFrom.trim() || null,
      dateTo: dateTo.trim() || null,
    });
    onClose();
  };

  return (
    <SheetModal visible={visible} onClose={onClose} title="Pencarian & Filter">
      <form className="filter-form" onSubmit={handleApply}>
        <Field label="Kata kunci (catatan / tag)" htmlFor="filter-keyword">
          <input
            id="filter-keyword"
            className="text-input"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="Contoh: kopi, #kerja, bca"
            autoComplete="off"
          />
        </Field>

        <Field label="Tipe Transaksi">
          <div className="chip-row" role="group" aria-label="Filter tipe transaksi">
            {(
              [
                ['all', 'Semua'],
                ['expense', 'Keluar'],
                ['income', 'Masuk'],
                ['transfer', 'Transfer'],
                ['adjustment', 'Penyesuaian'],
              ] as const
            ).map(([value, label]) => (
              <Chip
                key={value}
                label={label}
                active={type === value}
                onClick={() => setType(value)}
              />
            ))}
          </div>
        </Field>

        <Field label="Nominal Tepat (Rp)" htmlFor="filter-exact">
          <MoneyInput
            id="filter-exact"
            value={exactRaw}
            onChangeValue={setExactRaw}
            placeholder="Kosongkan jika pakai rentang"
          />
        </Field>

        <div className="form-two-col">
          <Field label="Minimal (Rp)" htmlFor="filter-min">
            <MoneyInput id="filter-min" value={minRaw} onChangeValue={setMinRaw} placeholder="0" />
          </Field>
          <Field label="Maksimal (Rp)" htmlFor="filter-max">
            <MoneyInput id="filter-max" value={maxRaw} onChangeValue={setMaxRaw} placeholder="0" />
          </Field>
        </div>

        <div className="form-two-col">
          <Field label="Dari tanggal" htmlFor="filter-date-from">
            <input
              id="filter-date-from"
              className="text-input"
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(event) => setDateFrom(event.target.value)}
            />
          </Field>
          <Field label="Sampai tanggal" htmlFor="filter-date-to">
            <input
              id="filter-date-to"
              className="text-input"
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => setDateTo(event.target.value)}
            />
          </Field>
        </div>

        <Field label="Dompet">
          <div className="chip-row" role="group" aria-label="Filter dompet">
            <Chip label="Semua" active={!walletId} onClick={() => setWalletId(null)} />
            {wallets.map((w) => (
              <Chip
                key={w.id}
                label={w.is_archived ? `${w.name} (arsip)` : w.name}
                active={walletId === w.id}
                onClick={() => setWalletId(walletId === w.id ? null : w.id)}
              />
            ))}
          </div>
        </Field>

        <Field label="Kategori / Sub-kategori">
          <div className="chip-row" role="group" aria-label="Filter kategori">
            <Chip label="Semua" active={!categoryId} onClick={() => setCategoryId(null)} />
            {categories.map((c) => (
              <Chip
                key={c.id}
                label={c.parent_name ? `${c.parent_name} / ${c.name}` : c.name}
                active={categoryId === c.id}
                color={c.color}
                onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}
              />
            ))}
          </div>
        </Field>

        <div className="filter-actions">
          <Button label="Reset" variant="outline" onClick={handleReset} className="filter-flex-btn" />
          <Button type="submit" label="Terapkan" className="filter-flex-btn" />
        </div>
      </form>
    </SheetModal>
  );
}
