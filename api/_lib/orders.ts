export const ORDER_STATUSES = ["new", "confirmed", "shipped", "completed", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface OrderLine { slug: string; name: string; type: string; units: number }

export interface StoredOrder {
  ref: string;
  createdAt: string;
  updatedAt: string;
  status: OrderStatus;
  business: string;
  license: string;
  contact: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  notes: string;
  lines: OrderLine[];
  totalUnits: number;
  /** Whether the order email reached the inbox in ORDER_EMAIL. */
  emailed: boolean;
  /** Private note, visible only in the dashboard. */
  adminNote: string;
}
