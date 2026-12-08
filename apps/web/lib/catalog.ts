export type Theme = {
  id: string;
  name: string;
  description?: string;
  style?: "classic" | "aurora" | "lantern" | "velvet";
  colors: { background: string; accent: string; text: string };
};

export type GiftArtwork = { name: string; image: string; animationKey: string };

export type Festival = {
  id: string;
  key: string;
  name: string;
  year: number;
  startDate: string;
  endDate: string;
  unlockMode: "daily" | "festival_day";
  defaultThemeId: string;
  themeKeys: string[];
  giftTypes: string[];
  giftCatalog: Record<string, GiftArtwork>;
  limits: { maxGiftsPerVisitor: number; maxMessageLength: number };
};

export type Feature = {
  key: string;
  enabled: boolean;
  allowed: boolean;
  effectivePrice?: { amountMinor: number; currency: string };
};

export type Verification = { siteKey: string | null };

export type SiteConfig = {
  name: string;
  festivals: Festival[];
  themes: Theme[];
  features: Feature[];
  verification?: Verification | null;
};

export type Slot = { id: string; slotNo: number; localDate: string; filled: boolean };

export type PublicCalendar = {
  slug: string;
  festivalId?: string;
  nickname: string;
  title: string;
  theme: Theme | null;
  dates: { startDate: string; endDate: string };
  status: "active" | "paused";
  closed: boolean;
  slots: Slot[];
};

export type PaymentOffer = {
  theme: string;
  name: string;
  description?: string;
  priceMinor: number;
  currency: string;
};

export type PaymentOrder = {
  id: string;
  featureKey: string;
  themeName: string;
  priceMinor: number;
  chargedMinor: number | null;
  currency: string;
  status: string;
  checkoutUrl?: string;
  checkoutExpiresAt?: number;
};

export type OwnerCalendar = {
  calendar: Omit<PublicCalendar, "slots"> & { description: string; timezone: string; allowAnonymous: boolean };
  themes: Theme[];
  slots: OwnerSlot[];
  testOffers?: { theme: string; name: string; priceMinor: number; currency: string }[];
  testOrders?: { id: string; featureKey: string; priceMinor: number; currency: string; status: string }[];
  payments?: { mode: "test" | "live"; offers: PaymentOffer[]; orders: PaymentOrder[] };
};

export type OwnerSlot = Slot & {
  unlockAt: number;
  opened: boolean;
  state: "empty" | "locked" | "available" | "opened" | "hidden";
};

export type GiftOptions = {
  verification?: Verification | null;
  allowAnonymous: boolean;
  maxMessageLength: number;
  items: { key: string; artwork: GiftArtwork | null }[];
};

export type OpenedGift = {
  giftId: string;
  message: string;
  senderName: string | null;
  anonymous: boolean;
  giftType: string;
  firstOpen: boolean;
  artwork: GiftArtwork | null;
};

const dateLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function formatDate(date: string) {
  return dateLabel.format(new Date(`${date}T00:00:00Z`));
}

export function sampleSlots(startDate: string, endDate: string): Slot[] {
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  const day = 86_400_000;
  return Array.from({ length: (end - start) / day + 1 }, (_, index) => {
    const date = new Date(start + index * day).toISOString().slice(0, 10);
    return { id: date, localDate: date, slotNo: index + 1, filled: false };
  });
}
