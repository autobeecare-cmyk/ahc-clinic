"use client";
import { type FormEvent, useState } from "react";
import { MonthPicker } from "@/components/MonthPicker";
import { Dialog, Field, Head, Loaded, Mode, Problem } from "@/components/ui";
import { db, type Expense, must, type Recurring } from "@/lib/db";
import { date, modeName, money, month, monthStart, today } from "@/lib/format";
import { useLoad, useSave } from "@/lib/hooks";

const groups = ["Rent", "Salary", "Electricity", "Water", "Internet and phone", "Cleaning", "Repairs", "Marketing", "Travel", "Other"];
type Draft = { recurring?: Recurring };

export default function Expenses() {
  const [at, setAt] = useState(() => monthStart(today()));
  const [open, setOpen] = useState<Draft | null>(null);
  const [repeat, setRepeat] = useState<Recurring | "new" | null>(null);
  const { busy, error, save } = useSave();
  const page = useLoad(async () => {
    const [expenses, recurring, confirmed] = await Promise.all([
      must(db.from("expenses").select("*").eq("removed", false).gte("spent_on", at).lt("spent_on", monthStart(at, 1)).order("spent_on", { ascending: false })) as Promise<Expense[]>,
      must(db.from("recurring_expenses").select("*").eq("active", true).order("category")) as Promise<Recurring[]>,
      must(db.from("expenses").select("recurring_id").eq("removed", false).eq("recurring_month", at)),
    ]);
    const done = new Set(confirmed.map((c) => c.recurring_id));
    return { expenses, recurring, waiting: recurring.filter((r) => !done.has(r.id)) };
  }, at);
  const saved = () => { setOpen(null); setRepeat(null); void page.reload(); };
  const remove = (x: Expense) => {
    if (confirm(`Remove ${x.category}, ${money(x.amount)}?`)) void save(() => must(db.from("expenses").update({ removed: true }).eq("id", x.id))).then(saved);
  };
  return (
    <>
      <Head title="Expenses"><button className="btn" onClick={() => setOpen({})}>Add expense</button></Head>
      <MonthPicker value={at} onChange={setAt} />
      <Problem>{error}</Problem>
      <Loaded from={page}>
        {({ expenses, recurring, waiting }) => (
          <div className="two">
            <section>
              <div className="head"><h2>Spent in {month(at)}</h2><b>{money(expenses.reduce((n, x) => n + x.amount, 0))}</b></div>
              {expenses.length ? (
                <ul className="rows">{expenses.map((x) => (
                  <li key={x.id}>
                    <span><b>{x.category}</b><small>{[date(x.spent_on), x.note, modeName(x.mode)].filter(Boolean).join(" · ")}</small></span>
                    <span className="sum"><b>{money(x.amount)}</b></span>
                    <button className="quiet" disabled={busy} aria-label={`Remove ${x.category}`} onClick={() => remove(x)}>Remove</button>
                  </li>
                ))}</ul>
              ) : <p className="empty">Nothing recorded for this month.</p>}
              <p className="soft">Medicine purchases are entered in Stock and added in the month report.</p>
            </section>
            <section>
              <div className="head"><h2>Every month</h2><button className="quiet" onClick={() => setRepeat("new")}>Add</button></div>
              {recurring.length ? (
                <ul className="rows">{recurring.map((r) => (
                  <li key={r.id}>
                    <button className="fill" onClick={() => setRepeat(r)}><span><b>{r.category}</b><small>{[r.note, money(r.amount)].filter(Boolean).join(" · ")}</small></span></button>
                    {waiting.includes(r) ? <button className="btn line" onClick={() => setOpen({ recurring: r })}>Confirm</button> : <small>Recorded</small>}
                  </li>
                ))}</ul>
              ) : <p className="empty">Add rent, salaries and other costs that repeat. Each month you only confirm them.</p>}
            </section>
          </div>
        )}
      </Loaded>
      {open && <ExpenseForm draft={open} at={at} onClose={() => setOpen(null)} onSaved={saved} />}
      {repeat && <RepeatForm item={repeat === "new" ? undefined : repeat} onClose={() => setRepeat(null)} onSaved={saved} />}
    </>
  );
}

const Groups = () => <datalist id="expense-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>;

function ExpenseForm({ draft: { recurring: r }, at, onClose, onSaved }: { draft: Draft; at: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ category: r?.category ?? "", note: r?.note ?? "", amount: String(r?.amount ?? ""), mode: "cash", spent_on: monthStart(today()) === at ? today() : at });
  const { busy, error, save } = useSave();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const row = { ...f, amount: Number(f.amount), ...(r && { recurring_id: r.id, recurring_month: at }) };
    void save(() => must(db.from("expenses").insert(row))).then((ok) => ok && onSaved());
  };
  return (
    <Dialog title={r ? `${r.category} for ${month(at)}` : "Add expense"} onClose={onClose}>
      <form onSubmit={submit}>
        {!r && <Field label="What for"><input required autoFocus list="expense-groups" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /></Field>}
        <Groups />
        <div className="pair">
          <Field label="Amount (₹)"><input type="number" inputMode="decimal" required min={0.01} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="Paid by"><Mode bank value={f.mode} onChange={(mode) => setF({ ...f, mode })} /></Field>
          <Field label="Date paid"><input type="date" required max={today()} value={f.spent_on} onChange={(e) => setF({ ...f, spent_on: e.target.value })} /></Field>
          <Field label="Note"><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        </div>
        <Problem>{error}</Problem>
        <button className="btn" disabled={busy}>Save expense</button>
      </form>
    </Dialog>
  );
}

function RepeatForm({ item, onClose, onSaved }: { item?: Recurring; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ category: item?.category ?? "", note: item?.note ?? "", amount: String(item?.amount ?? "") });
  const { busy, error, save } = useSave();
  const store = (active: boolean) => save(() => {
    const row = { ...f, amount: Number(f.amount) }, table = db.from("recurring_expenses");
    return must(item ? table.update({ ...row, active }).eq("id", item.id) : table.insert(row));
  }).then((ok) => ok && onSaved());
  return (
    <Dialog title="Monthly expense" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void store(true); }}>
        <Field label="What for"><input required list="expense-groups" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} /></Field>
        <Groups />
        <div className="pair">
          <Field label="Usual amount (₹)"><input type="number" inputMode="decimal" required min={0.01} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="Note"><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        </div>
        <Problem>{error}</Problem>
        <div className="actions"><button className="btn" disabled={busy}>Save</button>{item && <button type="button" className="quiet" disabled={busy} onClick={() => void store(false)}>Stop repeating</button>}</div>
      </form>
    </Dialog>
  );
}
