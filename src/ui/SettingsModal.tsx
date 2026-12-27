import { useState, type FormEvent } from 'react';
import { Archive, Check, ChevronRight, KeyRound, Moon, Shield, Sun } from 'lucide-react';
import { setMeta } from '@/core/db/repositories';
import { createPinHash } from '@/core/utils/crypto';
import { useFeedback } from '@/ui/feedback';
import { Button, SheetModal, Switch, cx } from '@/ui/components';
import { PALETTE_OPTIONS, useTheme, type PaletteId } from './theme';

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
  pinEnabled: boolean;
  onRefresh: () => void | Promise<void>;
  onOpenBackup: () => void;
}

export function SettingsModal({
  visible,
  onClose,
  pinEnabled,
  onRefresh,
  onOpenBackup,
}: SettingsModalProps) {
  const { theme, paletteId, setPaletteId, toggleTheme } = useTheme();
  const { toast, confirm } = useFeedback();
  const [pinDraft, setPinDraft] = useState('');
  const [settingPin, setSettingPin] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [disablingPin, setDisablingPin] = useState(false);

  const isDark = theme.mode === 'dark';

  const handleSavePin = async (event?: FormEvent) => {
    event?.preventDefault();
    const cleaned = pinDraft.replace(/[^0-9]/g, '');
    if (cleaned.length < 4 || cleaned.length > 6) {
      toast('Masukkan 4 sampai 6 digit angka.', {
        title: 'PIN tidak valid',
        variant: 'warning',
      });
      return;
    }
    try {
      setSavingPin(true);
      const { hash, salt } = await createPinHash(cleaned);
      await setMeta('pin_hash', hash);
      await setMeta('pin_salt', salt);
      await setMeta('pin_length', String(cleaned.length));
      setPinDraft('');
      setSettingPin(false);
      await onRefresh();
      toast(`Kunci PIN (${cleaned.length} digit) sudah diaktifkan.`, { title: 'Aktif' });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menyimpan PIN.', {
        title: 'Gagal',
        variant: 'error',
      });
    } finally {
      setSavingPin(false);
    }
  };

  const handleDisablePin = async () => {
    const ok = await confirm({
      title: 'Nonaktifkan Kunci PIN',
      message:
        'Hapus kunci PIN dari browser ini? MoneyFlow akan terbuka tanpa PIN saat dibuka berikutnya.',
      confirmLabel: 'Nonaktifkan',
      destructive: true,
    });
    if (!ok) return;
    try {
      setDisablingPin(true);
      await setMeta('pin_hash', '');
      await setMeta('pin_salt', '');
      await setMeta('pin_length', '');
      await setMeta('biometric_enabled', '0');
      await onRefresh();
      toast('Kunci PIN dinonaktifkan.');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Gagal menonaktifkan PIN.', {
        title: 'Gagal',
        variant: 'error',
      });
    } finally {
      setDisablingPin(false);
    }
  };

  const handleSelectPalette = (id: PaletteId) => {
    if (id === paletteId) return;
    setPaletteId(id);
  };

  return (
    <SheetModal visible={visible} onClose={onClose} title="Pengaturan">
      <div className="settings-body">
        <div className="settings-row-card">
          <div className="settings-row-left">
            <span className="settings-row-icon" aria-hidden="true">
              {isDark ? <Moon size={19} /> : <Sun size={19} />}
            </span>
            <div>
              <p className="settings-row-title">Mode Gelap</p>
              <p className="settings-row-sub">
                {isDark ? 'Tampilan gelap aktif' : 'Tampilan terang aktif'}
              </p>
            </div>
          </div>
          <Switch checked={isDark} onChange={() => toggleTheme()} label="Mode Gelap" />
        </div>

        <section className="settings-section" aria-labelledby="settings-palette-title">
          <h3 id="settings-palette-title" className="settings-section-title">
            Palet Warna
          </h3>
          <div className="palette-grid" role="group" aria-label="Pilih palet warna">
            {PALETTE_OPTIONS.map((opt) => {
              const selected = opt.id === paletteId;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={cx('palette-item', selected && 'is-selected')}
                  aria-pressed={selected}
                  onClick={() => handleSelectPalette(opt.id)}
                >
                  <span
                    className="palette-swatch"
                    style={{ backgroundColor: opt.swatch }}
                    aria-hidden="true"
                  >
                    {selected ? <Check size={13} strokeWidth={3} /> : null}
                  </span>
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        <section className="settings-section" aria-labelledby="settings-security-title">
          <h3 id="settings-security-title" className="settings-section-title">
            Keamanan
          </h3>
          <div className="settings-group">
            <div className="settings-group-row">
              <div className="settings-row-left">
                <span className="settings-row-icon" aria-hidden="true">
                  <KeyRound size={18} />
                </span>
                <div>
                  <p className="settings-row-title">Kunci PIN</p>
                  <p className="settings-row-sub">
                    {pinEnabled ? 'Aktif (SHA-256 lokal)' : 'Nonaktif'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className={cx('pill-action', pinEnabled && 'is-danger')}
                disabled={disablingPin}
                onClick={() => {
                  if (pinEnabled) {
                    void handleDisablePin();
                  } else {
                    setSettingPin((prev) => !prev);
                  }
                }}
              >
                {pinEnabled ? 'Hapus' : settingPin ? 'Batal' : 'Atur PIN'}
              </button>
            </div>

            {settingPin && !pinEnabled ? (
              <form className="pin-setup" onSubmit={(event) => void handleSavePin(event)}>
                <input
                  id="settings-pin-input"
                  className="text-input num"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  maxLength={6}
                  value={pinDraft}
                  onChange={(event) =>
                    setPinDraft(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))
                  }
                  placeholder="4–6 digit angka"
                  aria-label="PIN baru 4 sampai 6 digit"
                  autoFocus
                />
                <Button type="submit" label="Simpan" capsule loading={savingPin} />
              </form>
            ) : null}

            <p className="settings-footnote">
              PIN disimpan sebagai hash SHA-256 di browser ini. Saat PIN aktif, MoneyFlow meminta PIN
              setiap kali halaman dibuka. Biometrik tidak tersedia di versi web.
            </p>
          </div>
        </section>

        <button
          type="button"
          className="settings-row-card settings-link-card"
          onClick={() => {
            onClose();
            onOpenBackup();
          }}
        >
          <span className="settings-row-left">
            <span className="settings-row-icon" aria-hidden="true">
              <Archive size={19} />
            </span>
            <span>
              <span className="settings-row-title">Backup &amp; Restore</span>
              <span className="settings-row-sub">
                Ekspor/impor .xlsx, .csv, atau .json
              </span>
            </span>
          </span>
          <ChevronRight size={18} className="settings-chevron" aria-hidden="true" />
        </button>

        <p className="settings-about">
          <Shield size={13} aria-hidden="true" />
          MoneyFlow Web · Data tersimpan lokal di browser ini, tanpa akun dan tanpa server.
        </p>
      </div>
    </SheetModal>
  );
}
