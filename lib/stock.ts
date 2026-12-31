import type { StockLevel } from "./db";
import { date, today } from "./format";

/** Low stock, expired stock and expiry within 60 days, in words. Empty when all is well. */
export function warning(s: StockLevel) {
  const soon = s.next_expiry && s.next_expiry <= new Date(Date.parse(today()) + 60 * 864e5).toISOString().slice(0, 10);
  return [
    s.active && s.qty <= s.low_stock && (s.qty === 0 ? "Out of stock" : `Low: ${s.qty} ${s.unit} left`),
    s.expired > 0 && `${s.expired} ${s.unit} expired, remove from shelf`,
    soon && `Next expiry ${date(s.next_expiry!)}`,
  ].filter(Boolean).join(" · ");
}
