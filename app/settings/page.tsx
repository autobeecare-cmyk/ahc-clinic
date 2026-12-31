"use client";
import { type FormEvent, useState } from "react";
import { useMe } from "@/components/Shell";
import { Dialog, Field, Head, Loaded, Problem } from "@/components/ui";
import { db, must, type Role, type Staff } from "@/lib/db";
import { useLoad, useSave } from "@/lib/hooks";

export default function Settings() {
  const { can } = useMe();
  return (
    <>
      <Head title="Settings" />
      {can("settings") && <><ClinicForm /><StaffList /></>}
      <PasswordForm />
    </>
  );
}

function ClinicForm() {
  const { clinic, refresh } = useMe();
  const [f, setF] = useState({ name: clinic.name, address: clinic.address, phone: clinic.phone, email: clinic.email, bill_prefix: clinic.bill_prefix, bill_note: clinic.bill_note });
  const [done, setDone] = useState(false);
  const { busy, error, save } = useSave();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setDone(false); setF({ ...f, [k]: e.target.value }); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save(() => must(db.from("clinics").update(f).eq("id", clinic.id))).then((ok) => { if (ok) { setDone(true); refresh(); } });
  };
  return (
    <section>
      <h2>Printed on every bill</h2>
      <form onSubmit={submit}>
        <Field label="Clinic name"><input required value={f.name} onChange={set("name")} /></Field>
        <Field label="Address"><input required value={f.address} onChange={set("address")} /></Field>
        <div className="pair">
          <Field label="Phone"><input value={f.phone} onChange={set("phone")} /></Field>
          <Field label="Email"><input type="email" value={f.email} onChange={set("email")} /></Field>
          <Field label="Bill number starts with" hint="2 to 5 capital letters"><input required pattern="[A-Z]{2,5}" value={f.bill_prefix} onChange={set("bill_prefix")} /></Field>
          <Field label="Note at the bottom"><input value={f.bill_note} onChange={set("bill_note")} /></Field>
        </div>
        <Problem>{error}</Problem>
        <div className="actions"><button className="btn" disabled={busy}>Save</button>{done && <span role="status" style={{ alignSelf: "center" }}>Saved. Earlier bills keep their old details.</span>}</div>
      </form>
    </section>
  );
}

const roles: Record<Role, string> = {
  doctor: "Doctor: everything",
  receptionist: "Receptionist: patients, bills and stock",
};

function StaffList() {
  const { staff: me } = useMe();
  const people = useLoad<Staff[]>(() => must(db.from("staff").select("*").order("created_at")));
  const [open, setOpen] = useState<Staff | "new" | null>(null);
  return (
    <section>
      <div className="head"><h2>Staff</h2><button className="quiet" onClick={() => setOpen("new")}>Add</button></div>
      <Loaded from={people}>
        {(list) => (
          <ul className="rows">{list.map((s) => (
            <li key={s.id} className={s.active ? undefined : "off"}>
              <span><b>{s.name}</b><small>{s.email} · {!s.active ? "switched off" : s.user_id ? roles[s.role].split(":")[0] : "waiting for a login"}</small></span>
              {s.id === me.id ? <small>You</small> : <button className="quiet" onClick={() => setOpen(s)}>Edit</button>}
            </li>
          ))}</ul>
        )}
      </Loaded>
      <p className="soft">After adding someone, create their login with the same email in Supabase, under Authentication, Users.</p>
      {open && <StaffForm person={open === "new" ? undefined : open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); void people.reload(); }} />}
    </section>
  );
}

function StaffForm({ person, onClose, onSaved }: { person?: Staff; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: person?.name ?? "", email: person?.email ?? "", role: person?.role ?? "receptionist" as Role, active: person?.active ?? true });
  const { busy, error, save } = useSave();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const table = db.from("staff");
    void save(() => must(person
      ? table.update({ name: f.name, role: f.role, active: f.active }).eq("id", person.id)
      : table.insert({ name: f.name, role: f.role, email: f.email.trim().toLowerCase() }))).then((ok) => ok && onSaved());
  };
  return (
    <Dialog title={person ? "Edit staff" : "Add staff"} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Name"><input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email"><input type="email" required disabled={!!person} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Can do"><select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{Object.entries(roles).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
        {person && <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />Can sign in</label>}
        <Problem>{error}</Problem>
        <button className="btn" disabled={busy}>Save</button>
      </form>
    </Dialog>
  );
}

function PasswordForm() {
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const { busy, error, save } = useSave();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save(() => must<unknown>(db.auth.updateUser({ password }))).then((ok) => { if (ok) { setPassword(""); setDone(true); } });
  };
  return (
    <section>
      <h2>Your password</h2>
      <form onSubmit={submit}>
        <Field label="New password" hint="At least 10 characters"><input type="password" autoComplete="new-password" required minLength={10} value={password} onChange={(e) => { setDone(false); setPassword(e.target.value); }} /></Field>
        <Problem>{error}</Problem>
        <div className="actions"><button className="btn line" disabled={busy}>Change password</button>{done && <span role="status" style={{ alignSelf: "center" }}>Password changed.</span>}</div>
      </form>
    </section>
  );
}
