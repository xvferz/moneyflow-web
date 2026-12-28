import React, {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { LoaderCircle, X } from 'lucide-react';
import {
  formatDateInputMask,
  formatDateInputValue,
  formatRupiah,
  formatThousandInput,
  formatTimeInputMask,
  formatTimeInputValue,
  parseIndonesianDateTime,
} from '@/core/utils/format';
import { useTheme } from './theme';

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

type ButtonVariant = 'primary' | 'outline' | 'danger' | 'danger-outline' | 'soft' | 'ghost';

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  label: ReactNode;
  variant?: ButtonVariant;
  icon?: ReactNode;
  loading?: boolean;
  capsule?: boolean;
  block?: boolean;
  size?: 'sm' | 'md';
}

export function Button({
  label,
  variant = 'primary',
  icon,
  loading = false,
  capsule = false,
  block = false,
  size = 'md',
  className,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'btn',
        `btn-${variant}`,
        capsule && 'btn-capsule',
        block && 'btn-block',
        size === 'sm' && 'btn-sm',
        className
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <LoaderCircle size={16} className="spin" aria-hidden="true" />
      ) : icon ? (
        <span className="btn-icon" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <span>{label}</span>
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  children: ReactNode;
  tone?: 'default' | 'primary' | 'danger';
  size?: 'sm' | 'md';
  bordered?: boolean;
}

export function IconButton({
  label,
  children,
  tone = 'default',
  size = 'md',
  bordered = false,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'icon-btn',
        `icon-btn-${tone}`,
        bordered && 'icon-btn-bordered',
        size === 'sm' && 'icon-btn-sm',
        className
      )}
      aria-label={label}
      title={label}
      {...rest}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Surfaces & headings
// ---------------------------------------------------------------------------

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  padded?: boolean;
}

export function Card({ padded = true, className, children, ...rest }: CardProps) {
  return (
    <div className={cx('card', padded && 'card-pad', className)} {...rest}>
      {children}
    </div>
  );
}

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

export function ScreenHeader({ title, subtitle, actions }: ScreenHeaderProps) {
  return (
    <header className="screen-header">
      <div className="screen-header-text">
        <h1 className="screen-title">{title}</h1>
        {subtitle ? <p className="screen-subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="screen-header-actions">{actions}</div> : null}
    </header>
  );
}

interface FadeInProps {
  children: ReactNode;
  delay?: number;
  className?: string;
}

export function FadeIn({ children, delay = 0, className }: FadeInProps) {
  return (
    <div className={cx('fade-in', className)} style={{ animationDelay: `${Math.min(delay, 40)}ms` }}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Form controls
// ---------------------------------------------------------------------------

interface FieldProps {
  label?: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Field({ label, htmlFor, hint, className, children }: FieldProps) {
  return (
    <div className={cx('field', className)}>
      {label ? (
        <label className="field-label" htmlFor={htmlFor}>
          {label}
        </label>
      ) : null}
      {children}
      {hint ? <p className="helper-text">{hint}</p> : null}
    </div>
  );
}

function contrastText(hex: string | undefined): string | undefined {
  if (!hex) return undefined;
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return undefined;
  const value = Number.parseInt(match[1], 16);
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance > 0.18 ? '#101614' : '#FFFFFF';
}

interface ChipProps {
  label: ReactNode;
  active?: boolean;
  color?: string;
  onClick?: () => void;
}

export function Chip({ label, active = false, color, onClick }: ChipProps) {
  const style = {
    '--chip-color': color ?? 'var(--primary)',
    '--chip-on': contrastText(color) ?? 'var(--on-primary)',
  } as CSSProperties;
  return (
    <button
      type="button"
      className={cx('chip', active && 'active')}
      aria-pressed={active}
      onClick={onClick}
      style={style}
    >
      {label}
    </button>
  );
}

interface MoneyInputProps {
  value: string;
  onChangeValue: (next: string) => void;
  allowNegative?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  large?: boolean;
  id?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

export function MoneyInput({
  value,
  onChangeValue,
  allowNegative = false,
  placeholder = '0',
  autoFocus = false,
  large = false,
  id,
  ariaLabel,
  disabled = false,
}: MoneyInputProps) {
  return (
    <div className={cx('money-input', large && 'money-input-lg')}>
      <span className="money-prefix" aria-hidden="true">
        Rp
      </span>
      <input
        id={id}
        className="money-field num"
        type="text"
        inputMode={allowNegative ? 'text' : 'numeric'}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(event) => onChangeValue(formatThousandInput(event.target.value, allowNegative))}
      />
    </div>
  );
}

interface DateTimeInputProps {
  id: string;
  value: string;
  onChange: (next: string) => void;
  onValidChange?: (valid: boolean) => void;
}

/**
 * Indonesian date + 24-hour time input (`DD/MM/YYYY` and `HH:mm`) that emits the
 * stored `YYYY-MM-DD HH:mm:ss` value only when both parts form a valid date.
 */
export function DateTimeInput({ id, value, onChange, onValidChange }: DateTimeInputProps) {
  const [dateText, setDateText] = useState(() => formatDateInputValue(value));
  const [timeText, setTimeText] = useState(() => formatTimeInputValue(value));
  const lastValueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onValidChangeRef = useRef(onValidChange);

  useEffect(() => {
    onChangeRef.current = onChange;
    onValidChangeRef.current = onValidChange;
  });

  useEffect(() => {
    if (value !== lastValueRef.current) {
      lastValueRef.current = value;
      setDateText(formatDateInputValue(value));
      setTimeText(formatTimeInputValue(value));
    }
  }, [value]);

  const valid = parseIndonesianDateTime(dateText, timeText) !== null;

  useEffect(() => {
    onValidChangeRef.current?.(valid);
  }, [valid]);

  const updateDraft = (nextDate: string, nextTime: string) => {
    setDateText(nextDate);
    setTimeText(nextTime);
    const parsed = parseIndonesianDateTime(nextDate, nextTime);
    if (parsed) {
      lastValueRef.current = parsed;
      onChangeRef.current(parsed);
    }
  };

  return (
    <div className="date-time-wrap">
      <div className="date-time-input">
        <input
          id={id}
          className="text-input date-time-date num"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={dateText}
          placeholder="DD/MM/YYYY"
          maxLength={10}
          aria-label="Tanggal (DD/MM/YYYY)"
          aria-invalid={!valid || undefined}
          onChange={(event) => updateDraft(formatDateInputMask(event.target.value), timeText)}
        />
        <span className="date-time-sep" aria-hidden="true">
          ·
        </span>
        <input
          className="text-input date-time-time num"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={timeText}
          placeholder="HH:mm"
          maxLength={5}
          aria-label="Jam (HH:mm)"
          aria-invalid={!valid || undefined}
          onChange={(event) => updateDraft(dateText, formatTimeInputMask(event.target.value))}
        />
      </div>
      {!valid ? (
        <p className="date-time-error" role="status">
          Gunakan format tanggal DD/MM/YYYY dan jam HH:mm.
        </p>
      ) : null}
    </div>
  );
}

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
}

export function Switch({ checked, onChange, label, disabled = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled}
      className={cx('switch', checked && 'on')}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-thumb" aria-hidden="true" />
    </button>
  );
}

interface SegmentedProps<T extends string> {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: SegmentedProps<T>) {
  return (
    <div className="segment" role="tablist" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={value === option.value}
          className={cx('segment-btn', value === option.value && 'active')}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Feedback, progress, empty states
// ---------------------------------------------------------------------------

interface ProgressBarProps {
  ratio: number;
  color?: string;
  height?: number;
  label?: string;
  /** Grows the fill from 0 on mount (remount via key to replay). */
  animated?: boolean;
}

export function ProgressBar({ ratio, color, height = 8, label, animated = false }: ProgressBarProps) {
  const safe = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0;
  const pct = Math.round(safe * 100);
  return (
    <div
      className="progress"
      style={{ height }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
    >
      <div
        className={animated ? 'progress-fill is-animated' : 'progress-fill'}
        style={{ width: `${pct}%`, backgroundColor: color ?? 'var(--primary)' }}
      />
    </div>
  );
}

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ icon, title, message, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="empty-state">
      <div className="empty-icon" aria-hidden="true">
        {icon}
      </div>
      <h3 className="empty-title">{title}</h3>
      <p className="empty-msg">{message}</p>
      {actionLabel && onAction ? (
        <Button label={actionLabel} capsule onClick={onAction} className="empty-action" />
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Animated numbers
// ---------------------------------------------------------------------------

interface RollingCurrencyProps {
  value: number;
  formatter?: (value: number) => string;
  prefix?: string;
  suffix?: string;
  className?: string;
}

export function RollingCurrency({
  value,
  formatter = formatRupiah,
  prefix,
  suffix,
  className,
}: RollingCurrencyProps) {
  const { reducedMotion } = useTheme();
  const [display, setDisplay] = useState(value);
  const displayRef = useRef(value);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const from = displayRef.current;
    const to = value;
    if (from === to) return;

    if (reducedMotion) {
      displayRef.current = to;
      setDisplay(to);
      return;
    }

    const start = performance.now();
    const duration = 430;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = progress >= 1 ? to : from + (to - from) * eased;
      displayRef.current = next;
      setDisplay(next);
      if (progress < 1) {
        frameRef.current = requestAnimationFrame(tick);
      }
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [value, reducedMotion]);

  return (
    <span className={cx('num', className)}>
      {prefix}
      {formatter(Math.round(display))}
      {suffix}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Sheet / modal
// ---------------------------------------------------------------------------

let openSheetCount = 0;

function lockBodyScroll(): void {
  openSheetCount += 1;
  document.body.classList.add('modal-open');
}

function unlockBodyScroll(): void {
  openSheetCount = Math.max(0, openSheetCount - 1);
  if (openSheetCount === 0) document.body.classList.remove('modal-open');
}

interface SheetModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  size?: 'md' | 'lg';
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export function SheetModal({ visible, onClose, title, children, size = 'md' }: SheetModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!visible) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    lockBodyScroll();

    const panel = panelRef.current;
    const timer = window.setTimeout(() => {
      if (!panel) return;
      const preferred =
        panel.querySelector<HTMLElement>('[data-autofocus="true"]') ??
        panel.querySelector<HTMLElement>(
          'input:not([disabled]):not([type="hidden"]):not([type="file"]), textarea:not([disabled]), select:not([disabled])'
        );
      (preferred ?? panel).focus({ preventScroll: true });
    }, 70);

    const handleKeyDown = (event: KeyboardEvent) => {
      // A confirm dialog rendered on top owns Escape and focus trapping.
      if (document.querySelector('.confirm-overlay')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => element.getClientRects().length > 0
      );
      if (focusables.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || active === panel || !panel.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', handleKeyDown, true);
      unlockBodyScroll();
      if (previouslyFocused && document.contains(previouslyFocused)) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [visible]);

  if (!visible) return null;

  return createPortal(
    <div
      className="overlay sheet-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={cx('sheet', size === 'lg' && 'sheet-lg')}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="sheet-grabber" aria-hidden="true" />
        <div className="sheet-header">
          <h2 id={titleId} className="sheet-title">
            {title}
          </h2>
          <IconButton label="Tutup" size="sm" onClick={onClose}>
            <X size={19} aria-hidden="true" />
          </IconButton>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body
  );
}
