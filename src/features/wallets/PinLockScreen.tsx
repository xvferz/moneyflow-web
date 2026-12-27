import { useCallback, useEffect, useRef, useState } from 'react';
import { Delete, LockKeyhole, LockKeyholeOpen } from 'lucide-react';
import { verifyPin } from '@/core/utils/crypto';
import { cx } from '@/ui/components';

interface PinLockScreenProps {
  pinHash: string;
  pinSalt: string;
  pinLength: number;
  onUnlock: () => void;
}

const PAD_ROWS: string[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['ghost', '0', 'del'],
];

export function PinLockScreen({
  pinHash,
  pinSalt,
  pinLength,
  onUnlock,
}: PinLockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);

  const effectiveLength = Math.max(4, Math.min(6, pinLength || 4));
  const dotIndices = Array.from({ length: effectiveLength }, (_, idx) => idx);

  const verifyingRef = useRef(false);
  const unlockingRef = useRef(false);
  const unlockTimerRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);
  reducedMotionRef.current =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(
    () => () => {
      if (unlockTimerRef.current !== null) window.clearTimeout(unlockTimerRef.current);
    },
    []
  );

  const playUnlock = useCallback(() => {
    if (unlockingRef.current) return;
    unlockingRef.current = true;
    setError(null);
    setUnlocked(true);
    const delay = reducedMotionRef.current ? 200 : 860;
    unlockTimerRef.current = window.setTimeout(onUnlock, delay);
  }, [onUnlock]);

  const handleDigit = useCallback(
    (digit: string) => {
      if (unlocked || verifyingRef.current) return;
      if (pin.length >= effectiveLength) return;
      const next = `${pin}${digit}`;
      setPin(next);
      setError(null);

      if (next.length === effectiveLength) {
        verifyingRef.current = true;
        void verifyPin(next, pinHash, pinSalt).then((ok) => {
          verifyingRef.current = false;
          if (ok) {
            playUnlock();
          } else {
            setShakeKey((key) => key + 1);
            setError('PIN salah. Silakan coba lagi.');
            setPin('');
          }
        });
      }
    },
    [effectiveLength, pin, pinHash, pinSalt, playUnlock, unlocked]
  );

  const handleBackspace = useCallback(() => {
    if (unlocked) return;
    setPin((prev) => prev.slice(0, -1));
    setError(null);
  }, [unlocked]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault();
        handleDigit(event.key);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        handleBackspace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, handleDigit]);

  return (
    <main
      className={cx('pin-screen', unlocked && 'is-unlocked')}
      aria-label="MoneyFlow terkunci dengan PIN"
    >
      <div className="pin-icon" aria-hidden="true">
        {unlocked ? <LockKeyholeOpen size={30} /> : <LockKeyhole size={30} />}
      </div>

      {unlocked ? (
        <div className="pin-welcome" role="status">
          <h1 className="pin-welcome-title">Selamat datang kembali</h1>
          <p className="pin-welcome-sub">Berhasil terbuka</p>
        </div>
      ) : (
        <div className="pin-header">
          <h1 className="pin-title">MoneyFlow Terkunci</h1>
          <p className="pin-subtitle">Masukkan PIN {effectiveLength} digit</p>
        </div>
      )}

      <div className="pin-interactive" aria-hidden={unlocked}>
        <div
          key={shakeKey}
          className={cx('pin-dots', shakeKey > 0 && 'is-shaking')}
          role="status"
          aria-label={`${pin.length} dari ${effectiveLength} digit terisi`}
        >
          {dotIndices.map((idx) => (
            <span key={idx} className={cx('pin-dot', idx < pin.length && 'is-filled')} />
          ))}
        </div>

        <p className="pin-error" role="alert">
          {error ?? ''}
        </p>

        <div className="pin-pad">
          {PAD_ROWS.map((row, rowIdx) => (
            <div key={rowIdx} className="pin-row">
              {row.map((key) => {
                if (key === 'ghost') {
                  return <span key={key} className="pin-key is-ghost" aria-hidden="true" />;
                }
                if (key === 'del') {
                  return (
                    <button
                      key={key}
                      type="button"
                      className="pin-key"
                      aria-label="Hapus digit"
                      disabled={unlocked}
                      onClick={handleBackspace}
                    >
                      <Delete size={24} aria-hidden="true" />
                    </button>
                  );
                }
                return (
                  <button
                    key={key}
                    type="button"
                    className="pin-key num"
                    disabled={unlocked}
                    onClick={() => handleDigit(key)}
                  >
                    {key}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <p className="pin-hint">Kamu juga bisa mengetik angka lewat keyboard.</p>
      </div>
    </main>
  );
}
