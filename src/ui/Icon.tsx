import {
  ArrowLeftRight,
  Banknote,
  Briefcase,
  Building2,
  Car,
  CircleEllipsis,
  Clock,
  CreditCard,
  Film,
  Gift,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Tag,
  Utensils,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

// Icons stored in SQLite keep the original Ionicons names from the mobile app;
// this map renders them with the web icon set without touching the data format.
const ICON_MAP: Record<string, LucideIcon> = {
  'restaurant-outline': Utensils,
  'car-outline': Car,
  'receipt-outline': ReceiptText,
  'swap-horizontal-outline': ArrowLeftRight,
  'bag-handle-outline': ShoppingBag,
  'film-outline': Film,
  'briefcase-outline': Briefcase,
  'gift-outline': Gift,
  'ellipsis-horizontal-circle-outline': CircleEllipsis,
  'pricetag-outline': Tag,
  'cash-outline': Banknote,
  'business-outline': Building2,
  'phone-portrait-outline': Smartphone,
  'shield-checkmark-outline': ShieldCheck,
  'card-outline': CreditCard,
  'time-outline': Clock,
  'wallet-outline': Wallet,
  'construct-outline': Wrench,
};

export function iconFor(name: string | null | undefined): LucideIcon {
  if (!name) return Tag;
  return ICON_MAP[name] ?? Tag;
}

interface IconProps {
  name: string | null | undefined;
  size?: number;
  color?: string;
  strokeWidth?: number;
  className?: string;
}

export function DynamicIcon({ name, size = 18, color, strokeWidth = 2, className }: IconProps) {
  const Component = iconFor(name);
  return (
    <Component
      size={size}
      color={color ?? 'currentColor'}
      strokeWidth={strokeWidth}
      className={className}
      aria-hidden="true"
    />
  );
}
