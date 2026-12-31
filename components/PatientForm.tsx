import { type FormEvent, useState } from "react";
import { db, must, type Patient } from "@/lib/db";
import { today } from "@/lib/format";
import { useSave } from "@/lib/hooks";
import { Dialog, Field, Problem } from "./ui";

const thisYear = () => Number(today().slice(0, 4));

export function PatientForm({ patient, name = "", onClose, onSaved }: { patient?: Patient; name?: string; onClose: () => void; onSaved: (p: Patient) => void }) {
  const digits = /^[\d+ ]+$/.test(name);
  const [f, setF] = useState({
    name: patient?.name ?? (digits ? "" : name),
    phone: patient?.phone ?? (digits ? name : ""),
    age: patient?.birth_year ? String(thisYear() - patient.birth_year) : "",
    place: patient?.place ?? "",
  });
  const { busy, error, save } = useSave();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // the pop-up can sit inside the bill form
    void save(async () => {
      const row = { name: f.name.trim(), phone: f.phone.trim(), birth_year: f.age ? thisYear() - Number(f.age) : null, place: f.place.trim() };
      const table = db.from("patients");
      onSaved(await must((patient ? table.update(row).eq("id", patient.id) : table.insert(row)).select().single()));
    });
  };
  return (
    <Dialog title={patient ? "Edit patient" : "New patient"} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Name"><input required autoFocus value={f.name} onChange={set("name")} /></Field>
        <Field label="Phone"><input type="tel" inputMode="tel" value={f.phone} onChange={set("phone")} /></Field>
        <div className="pair">
          <Field label="Age"><input type="number" inputMode="numeric" min={0} max={120} value={f.age} onChange={set("age")} /></Field>
          <Field label="Place"><input value={f.place} onChange={set("place")} /></Field>
        </div>
        <Problem>{error}</Problem>
        <button className="btn" disabled={busy}>Save patient</button>
      </form>
    </Dialog>
  );
}
