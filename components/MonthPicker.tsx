import { month, monthStart, today } from "@/lib/format";

export function MonthPicker({ value, onChange }: { value: string; onChange: (first: string) => void }) {
  return (
    <div className="actions" style={{ alignItems: "center" }}>
      <button className="btn line" aria-label="Previous month" onClick={() => onChange(monthStart(value, -1))}>‹</button>
      <b style={{ minWidth: 140, textAlign: "center" }}>{month(value)}</b>
      <button className="btn line" aria-label="Next month" disabled={value >= monthStart(today())} onClick={() => onChange(monthStart(value, 1))}>›</button>
    </div>
  );
}
