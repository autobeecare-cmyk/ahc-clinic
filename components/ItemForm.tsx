import { type FormEvent, useState } from "react";
import { db, type Item, must } from "@/lib/db";
import { useSave } from "@/lib/hooks";
import { Dialog, Field, Problem } from "./ui";

export function ItemForm({ item, kind, categories = [], onClose, onSaved }: { item?: Item; kind: Item["kind"]; categories?: string[]; onClose: () => void; onSaved: (i: Item) => void }) {
  const [f, setF] = useState({
    name: item?.name ?? "", category: item?.category ?? "", unit: item?.unit ?? "", minutes: String(item?.minutes ?? ""),
    price: String(item?.price ?? ""), low_stock: String(item?.low_stock ?? 0), active: item?.active ?? true,
  });
  const { busy, error, save } = useSave();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void save(async () => {
      const row = {
        name: f.name.trim(), category: f.category.trim(), unit: f.unit.trim(), minutes: f.minutes ? Number(f.minutes) : null,
        price: f.price === "" ? null : Number(f.price), low_stock: Number(f.low_stock || 0),
      };
      const table = db.from("items");
      onSaved(await must((item ? table.update({ ...row, active: f.active }).eq("id", item.id) : table.insert({ ...row, kind })).select().single()));
    });
  };
  const medicine = kind === "medicine";
  return (
    <Dialog title={`${item ? "Edit" : "New"} ${kind}`} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Name"><input required autoFocus={!item} value={f.name} onChange={set("name")} /></Field>
        <Field label="Group" hint={medicine ? "For example Oils, Tablets, Kashayam" : undefined}>
          <input list="groups" value={f.category} onChange={set("category")} />
        </Field>
        <datalist id="groups">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        <div className="pair">
          <Field label={medicine ? "Selling price (₹)" : "Fee (₹)"}><input type="number" inputMode="decimal" min={0} step="0.01" autoFocus={!!item} value={f.price} onChange={set("price")} /></Field>
          {medicine
            ? <Field label="Sold by" hint="bottle, strip, 100 ml"><input value={f.unit} onChange={set("unit")} /></Field>
            : <Field label="Minutes"><input type="number" inputMode="numeric" min={1} value={f.minutes} onChange={set("minutes")} /></Field>}
        </div>
        {medicine && <Field label="Warn me when stock falls to"><input type="number" inputMode="decimal" min={0} step="0.01" value={f.low_stock} onChange={set("low_stock")} /></Field>}
        {item && <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />In use. Untick to hide it from new bills.</label>}
        <Problem>{error}</Problem>
        <button className="btn" disabled={busy}>Save</button>
      </form>
    </Dialog>
  );
}
