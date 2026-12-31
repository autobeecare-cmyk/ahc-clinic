"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { ItemPicker } from "@/components/ItemPicker";
import { PatientForm } from "@/components/PatientForm";
import { Field, Head, Loaded, Mode, Problem } from "@/components/ui";
import { db, type Item, must, type Patient } from "@/lib/db";
import { money, today, uuid } from "@/lib/format";
import { useLoad, useSave } from "@/lib/hooks";

type Line = { item: Item; qty: string; price: string };
const round = (n: number) => Math.round(n * 100) / 100;
const amount = (l: Line) => round(Number(l.qty) * Number(l.price));

export default function NewBill() {
  const router = useRouter();
  const patientId = useSearchParams().get("patient");
  const catalogue = useLoad(async () => {
    const [items, stock] = await Promise.all([
      must(db.from("items").select("*").eq("active", true).order("name")) as Promise<Item[]>,
      must(db.from("stock_levels").select("id, qty")),
    ]);
    return { items, left: new Map(stock.map((s) => [s.id as string, s.qty as number])) };
  });
  const [request] = useState(uuid);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [discount, setDiscount] = useState("");
  const [paid, setPaid] = useState<string | null>(null); // null follows the total
  const [mode, setMode] = useState("cash");
  const [on, setOn] = useState(today);
  const { busy, error, save } = useSave();

  useEffect(() => {
    if (patientId) void db.from("patients").select("*").eq("id", patientId).single().then(({ data }) => data && setPatient(data));
  }, [patientId]);

  const add = (item: Item) => setLines((all) => {
    const at = all.findIndex((l) => l.item.id === item.id);
    if (at < 0) return [...all, { item, qty: "1", price: String(item.price ?? "") }];
    return all.map((l, i) => (i === at ? { ...l, qty: String(Number(l.qty) + 1) } : l));
  });
  const change = (at: number, part: Partial<Line>) => setLines(lines.map((l, i) => (i === at ? { ...l, ...part } : l)));

  const subtotal = round(lines.reduce((n, l) => n + amount(l), 0));
  const total = round(subtotal - Number(discount));
  const paying = paid === null ? total : Number(paid);
  const due = round(total - paying);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save(async () => {
      const id = await must(db.rpc("create_bill", { p: {
        request_id: request, patient_id: patient?.id ?? null, bill_date: on, discount: Number(discount), paid: paying, mode,
        lines: lines.map((l) => ({ item_id: l.item.id, qty: Number(l.qty), price: l.price === "" ? null : Number(l.price) })),
      } }));
      router.replace(`/bills/view/?id=${id}`);
    });
  };

  return (
    <>
      <Head title="New bill" />
      <Loaded from={catalogue}>
        {({ items, left }) => (
          <form onSubmit={submit} style={{ gap: 28 }}>
            <section><h2>Patient</h2><PatientPicker patient={patient} onPick={setPatient} /></section>
            <section>
              <h2>Services and medicines</h2>
              <ItemPicker items={items} left={left} label="Search a service or medicine" onPick={add} />
              {lines.length > 0 && (
                <ul className="lines">
                  {lines.map((l, i) => (
                    <li key={l.item.id}>
                      <span className="head"><span><b>{l.item.name}</b>{l.item.kind === "medicine" && <small> · {left.get(l.item.id) ?? 0} {l.item.unit} left</small>}</span>
                        <button type="button" className="quiet" aria-label={`Remove ${l.item.name}`} onClick={() => setLines(lines.filter((x) => x !== l))}>Remove</button></span>
                      <Field label="Quantity"><input type="number" inputMode="decimal" required min={0.01} step="0.01" max={l.item.kind === "medicine" ? left.get(l.item.id) ?? 0 : undefined} value={l.qty} onChange={(e) => change(i, { qty: e.target.value })} /></Field>
                      <Field label="Price (₹)"><input type="number" inputMode="decimal" required min={0} step="0.01" value={l.price} onChange={(e) => change(i, { price: e.target.value })} /></Field>
                      <output>{money(amount(l))}</output>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {lines.length > 0 && (
              <section>
                <h2>Payment</h2>
                <div className="pair">
                  <Field label="Discount (₹)"><input type="number" inputMode="decimal" min={0} max={subtotal} step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
                  <Field label="Bill date"><input type="date" required max={today()} value={on} onChange={(e) => setOn(e.target.value)} /></Field>
                  <Field label="Paid now (₹)" hint="Lower this to leave a balance"><input type="number" inputMode="decimal" min={0} max={total} step="0.01" value={paid ?? String(total)} onChange={(e) => setPaid(e.target.value)} /></Field>
                  <Field label="Paid by"><Mode value={mode} onChange={setMode} /></Field>
                </div>
                <div className="sums">
                  {Number(discount) > 0 && <div><span>Before discount</span><span>{money(subtotal)}</span></div>}
                  <div className="strong"><span>Total</span><span>{money(total)}</span></div>
                  {due > 0 && <div className="red"><span>Balance due</span><span>{money(due)}</span></div>}
                </div>
              </section>
            )}
            <Problem>{error || (due > 0 && !patient && lines.length ? "Choose a patient to leave a balance due." : "")}</Problem>
            <button className="btn" disabled={busy || !lines.length || (due > 0 && !patient)}>{busy ? "Saving…" : "Save bill"}</button>
          </form>
        )}
      </Loaded>
    </>
  );
}

function PatientPicker({ patient, onPick }: { patient: Patient | null; onPick: (p: Patient | null) => void }) {
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(false);
  const found = useLoad<Patient[]>(async () => (text.trim() ? must(db.from("patients").select("*").ilike("search", `%${text.trim()}%`).order("name").limit(8)) : []), text);
  if (patient) return <div className="chosen"><span><b>{patient.name}</b> <small>{patient.phone}</small></span><button type="button" className="quiet" onClick={() => onPick(null)}>Change</button></div>;
  return (
    <div>
      <input className="search" type="search" aria-label="Search patient" placeholder="Name or phone. Leave empty for a walk-in." value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
      {text.trim() && (
        <div className="pick">
          {found.data?.map((p) => <button key={p.id} type="button" onClick={() => { onPick(p); setText(""); }}><span>{p.name}</span><small>{[p.phone, p.place].filter(Boolean).join(" · ")}</small></button>)}
          <button type="button" onClick={() => setAdding(true)}><b>Add “{text.trim()}” as a new patient</b></button>
        </div>
      )}
      <Problem>{found.error}</Problem>
      {adding && <PatientForm name={text.trim()} onClose={() => setAdding(false)} onSaved={(p) => { setAdding(false); setText(""); onPick(p); }} />}
    </div>
  );
}
