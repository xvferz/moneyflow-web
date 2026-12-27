import { useRef, useState, type ChangeEvent } from 'react';
import {
  Archive,
  Braces,
  CloudUpload,
  Download,
  FileSpreadsheet,
  FileText,
  Shield,
  TriangleAlert,
} from 'lucide-react';
import type { ImportPreviewSummary } from '@/core/models';
import { daysSince, formatShortDate } from '@/core/utils/format';
import { useFeedback } from '@/ui/feedback';
import { Button, Card, SheetModal, cx } from '@/ui/components';
import { useTheme } from '@/ui/theme';
import {
  buildBackupExport,
  confirmImportBackup,
  previewBackupImport,
  type BackupFormat,
} from './backupService';

interface BackupPanelProps {
  lastBackupAt: string;
  onChanged: () => void | Promise<void>;
}

const FORMAT_LABELS: Record<ImportPreviewSummary['sourceFormat'], string> = {
  xlsx: 'Excel (.xlsx)',
  csv: 'CSV (.csv)',
  json: 'JSON (.json)',
};

function downloadBackupFile(file: {
  fileName: string;
  mimeType: string;
  data: string | Uint8Array;
}): void {
  const parts: BlobPart[] =
    typeof file.data === 'string' ? [file.data] : [new Uint8Array(file.data)];
  const blob = new Blob(parts, { type: file.mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = file.fileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function BackupPanel({ lastBackupAt, onChanged }: BackupPanelProps) {
  const { theme } = useTheme();
  const { toast } = useFeedback();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busyFormat, setBusyFormat] = useState<BackupFormat | 'import' | null>(null);
  const [preview, setPreview] = useState<ImportPreviewSummary | null>(null);
  const [importing, setImporting] = useState(false);

  const daysAgo = daysSince(lastBackupAt);
  const isOverdue = daysAgo === null || daysAgo > 30;

  const handleExport = async (format: BackupFormat) => {
    if (busyFormat) return;
    try {
      setBusyFormat(format);
      const file = await buildBackupExport(format);
      downloadBackupFile(file);
      await onChanged();
      toast(`File ${file.fileName} diunduh ke perangkat ini.`, { title: 'Backup Berhasil' });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal membuat file backup.', {
        title: 'Gagal Ekspor',
        variant: 'error',
      });
    } finally {
      setBusyFormat(null);
    }
  };

  const handlePickFile = () => {
    if (busyFormat) return;
    inputRef.current?.click();
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      setBusyFormat('import');
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.pdf')) {
        toast(
          'Impor PDF belum didukung. Gunakan file .xlsx, .csv, atau .json dari ekspor MoneyFlow.',
          { title: 'Format PDF Dilewati', variant: 'warning' }
        );
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const summary = await previewBackupImport({ name: file.name, bytes });
      setPreview(summary);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Format file tidak valid.', {
        title: 'Gagal Membaca File',
        variant: 'error',
      });
    } finally {
      setBusyFormat(null);
    }
  };

  const handleConfirmImport = async () => {
    if (!preview || importing) return;
    try {
      setImporting(true);
      const res = await confirmImportBackup(preview);
      setPreview(null);
      await onChanged();
      toast(
        `Berhasil menambahkan ${res.insertedTransactions} transaksi baru (${res.skippedTransactions} duplikat dilewati).`,
        { title: 'Impor Selesai' }
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Terjadi kesalahan saat mengimpor.', {
        title: 'Gagal Impor',
        variant: 'error',
      });
    } finally {
      setImporting(false);
    }
  };

  const importLabel =
    busyFormat === 'import' ? 'Membaca file...' : 'Impor dari MoneyFlow Mobile';

  return (
    <Card className="backup-card">
      <div className="backup-header">
        <span className="backup-header-icon" aria-hidden="true">
          <Archive size={20} />
        </span>
        <div>
          <h2 className="backup-title">Backup &amp; Restore Lokal</h2>
          <p
            className={cx('backup-status', isOverdue && 'is-overdue')}
            style={{ color: isOverdue ? theme.warning : theme.textSecondary }}
          >
            Backup terakhir:{' '}
            {lastBackupAt
              ? `${formatShortDate(lastBackupAt)} (${Math.max(0, daysAgo ?? 0)} hari lalu)`
              : 'Belum pernah'}
          </p>
        </div>
      </div>

      <div className="export-grid" role="group" aria-label="Ekspor backup">
        <button
          type="button"
          className="export-btn is-primary"
          disabled={busyFormat !== null}
          onClick={() => void handleExport('xlsx')}
        >
          <span className="export-btn-icon" aria-hidden="true">
            <FileSpreadsheet size={20} />
          </span>
          <span className="export-btn-label">
            {busyFormat === 'xlsx' ? 'Menyiapkan...' : 'Ekspor .XLSX'}
          </span>
          <span className="export-btn-hint">4 sheet</span>
        </button>

        <button
          type="button"
          className="export-btn"
          disabled={busyFormat !== null}
          onClick={() => void handleExport('csv')}
        >
          <span className="export-btn-icon" aria-hidden="true">
            <FileText size={20} />
          </span>
          <span className="export-btn-label">
            {busyFormat === 'csv' ? 'Menyiapkan...' : 'Ekspor .CSV'}
          </span>
          <span className="export-btn-hint">UTF-8 BOM</span>
        </button>

        <button
          type="button"
          className="export-btn"
          disabled={busyFormat !== null}
          onClick={() => void handleExport('json')}
        >
          <span className="export-btn-icon" aria-hidden="true">
            <Braces size={20} />
          </span>
          <span className="export-btn-label">
            {busyFormat === 'json' ? 'Menyiapkan...' : 'Ekspor .JSON'}
          </span>
          <span className="export-btn-hint">Semua tabel</span>
        </button>
      </div>

      <input
        ref={inputRef}
        type="file"
        className="visually-hidden"
        accept=".json,.xlsx,.xls,.csv,.pdf,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,application/pdf"
        onChange={(event) => void handleFileChange(event)}
        tabIndex={-1}
        aria-hidden="true"
      />

      <Button
        label={importLabel}
        variant="outline"
        block
        icon={<CloudUpload size={17} />}
        loading={busyFormat === 'import'}
        disabled={busyFormat !== null}
        onClick={handlePickFile}
        className="import-btn"
      />

      <p className="import-hint">
        Mendukung impor dari MoneyFlow Mobile: <strong>.json</strong>, <strong>.xlsx</strong>, dan{' '}
        <strong>.csv</strong>. Pratinjau ditampilkan dulu; data yang sudah ada tidak ditimpa dan
        duplikat dilewati. File <strong>.pdf</strong> belum didukung.
      </p>

      <div className="security-note">
        <Shield size={16} aria-hidden="true" />
        <p className="security-note-text">
          File backup tidak dienkripsi otomatis. Data MoneyFlow tersimpan lokal di browser ini
          (IndexedDB); unduh backup berkala dan simpan di folder atau penyimpanan yang aman.
        </p>
      </div>

      <SheetModal
        visible={!!preview}
        onClose={() => setPreview(null)}
        title="Pratinjau Impor Data"
        size="lg"
      >
        {preview ? (
          <div className="preview-content">
            <div className="preview-file-row">
              <span className="preview-file">{preview.fileName}</span>
              <span className="preview-format">{FORMAT_LABELS[preview.sourceFormat]}</span>
            </div>

            <div className="preview-grid">
              <div className="preview-stat is-strong">
                <span className="preview-stat-label">Transaksi baru</span>
                <strong className="preview-stat-value num">{preview.newTransactions}</strong>
              </div>
              <div className="preview-stat">
                <span className="preview-stat-label">Duplikat dilewati</span>
                <strong className="preview-stat-value num">{preview.duplicateTransactions}</strong>
              </div>
              <div className="preview-stat">
                <span className="preview-stat-label">Dompet baru</span>
                <strong className="preview-stat-value num">{preview.newWallets}</strong>
              </div>
              <div className="preview-stat">
                <span className="preview-stat-label">Kategori baru</span>
                <strong className="preview-stat-value num">{preview.newCategories}</strong>
              </div>
              <div className="preview-stat">
                <span className="preview-stat-label">Anggaran baru</span>
                <strong className="preview-stat-value num">{preview.newBudgets}</strong>
              </div>
              <div className="preview-stat">
                <span className="preview-stat-label">Target tabungan baru</span>
                <strong className="preview-stat-value num">{preview.newGoals}</strong>
              </div>
              <div className="preview-stat">
                <span className="preview-stat-label">Jadwal rutin baru</span>
                <strong className="preview-stat-value num">{preview.newRecurring}</strong>
              </div>
              <div className="preview-stat">
                <span className="preview-stat-label">Baris tidak valid</span>
                <strong className="preview-stat-value num">{preview.skippedInvalid ?? 0}</strong>
              </div>
            </div>

            {(preview.truncatedBudgets ?? 0) > 0 || (preview.truncatedGoals ?? 0) > 0 ? (
              <p className="preview-note">
                Dilewati karena sudah ada atau tidak valid:{' '}
                {preview.truncatedBudgets ?? 0} anggaran, {preview.truncatedGoals ?? 0} target
                tabungan.
              </p>
            ) : null}

            {preview.warnings && preview.warnings.length > 0 ? (
              <div className="preview-warnings" role="note">
                <p className="preview-warnings-title">
                  <TriangleAlert size={15} aria-hidden="true" />
                  Catatan impor
                </p>
                <ul className="preview-warnings-list">
                  {preview.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="security-note">
              <Shield size={16} aria-hidden="true" />
              <p className="security-note-text">
                Impor bersifat menambah saja: data yang sudah ada tidak ditimpa, UUID yang sama
                dilewati, dan semua perubahan diterapkan sekaligus atau dibatalkan semua.
              </p>
            </div>

            <div className="preview-actions">
              <Button
                label="Batal"
                variant="outline"
                onClick={() => setPreview(null)}
                disabled={importing}
                className="flex-one"
              />
              <Button
                label="Impor Sekarang"
                icon={<Download size={16} />}
                loading={importing}
                onClick={() => void handleConfirmImport()}
                className="flex-one"
              />
            </div>
          </div>
        ) : null}
      </SheetModal>
    </Card>
  );
}
