"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { BillRows } from "@/components/BillRows";
import { PatientForm } from "@/components/PatientForm";
import { Head, Loaded } from "@/components/ui";
import { type BillRow, billRow, db, must, type Patient } from "@/lib/db";
import { money, today } from "@/lib/format";
import { useLoad } from "@/lib/hooks";

export default function PatientPage() {
  const id = useSearchParams().get("id") ?? "";
  const [editing, setEditing] = useState(false);
  const page = useLoad(async () => {
    const [patient, bills] = await Promise.all([
      must(db.from("patients").select("*").eq("id", id).single()) as Promise<Patient>,
      must(db.from("bills").select(billRow).eq("patient_id", id).order("bill_date", { ascending: false }).order("created_at", { ascending: false })) as Promise<BillRow[]>,
    ]);
    return { patient, bills };
  }, id);
  return (
    <Loaded from={page}>
      {({ patient: p, bills }) => {
        const due = bills.reduce((n, b) => n + b.due, 0);
        return (
          <>
            <Head title={p.name}>
              <Link className="btn" href={`/bills/new/?patient=${p.id}`}>New bill</Link>
              <button className="btn line" onClick={() => setEditing(true)}>Edit</button>
            </Head>
            <p className="soft">{[p.phone, p.birth_year && `Age ${Number(today().slice(0, 4)) - p.birth_year}`, p.place].filter(Boolean).join(" · ")}</p>
            {due > 0 && <p className="problem">{money(due)} is due from this patient.</p>}
            <section><h2>Bills</h2><BillRows bills={bills} empty="No bills yet." /></section>
            {editing && <PatientForm patient={p} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void page.reload(); }} />}
          </>
        );
      }}
    </Loaded>
  );
}
