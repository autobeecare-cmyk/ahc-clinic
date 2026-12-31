import { createClient } from "@supabase/supabase-js";

export const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_KEY!);

type Result<T> = { data: T; error: { message: string; code?: string } | null };

/** Returns the data, or throws an error with words the person can act on. */
export async function must<T>(query: PromiseLike<Result<T>>): Promise<NonNullable<T>> {
  const { data, error } = await query;
  if (error) {
    if (error.code === "23505") throw new Error("This already exists.");
    if (error.code === "42501") throw new Error("Your login does not allow this.");
    if (/fetch/i.test(error.message)) throw new Error("No connection. Check the internet and try again.");
    throw new Error(error.message);
  }
  return data as NonNullable<T>;
}

export type Permission = "bill" | "cancel" | "stock" | "fees" | "money" | "settings";
export type Role = "doctor" | "receptionist";
export type Staff = { id: string; user_id: string | null; name: string; email: string; role: Role; active: boolean };
export type Clinic = { id: string; name: string; address: string; phone: string; email: string; bill_prefix: string; bill_note: string };
export type Patient = { id: string; name: string; phone: string; birth_year: number | null; place: string };
export type Item = {
  id: string; kind: "service" | "medicine"; category: string; name: string; unit: string;
  minutes: number | null; price: number | null; low_stock: number; active: boolean;
};
export type BillRow = {
  id: string; number: string; bill_date: string; patient_id: string | null; patient_name: string;
  total: number; due: number; cancelled_at: string | null;
};
export type Bill = BillRow & {
  patient_phone: string; clinic_name: string; clinic_address: string; clinic_contact: string;
  subtotal: number; discount: number; paid: number; cancel_reason: string | null;
  bill_lines: { id: string; position: number; name: string; unit: string; qty: number; price: number; amount: number }[];
  payments: { id: string; amount: number; mode: string; paid_on: string }[];
};
export type StockLevel = {
  id: string; name: string; unit: string; low_stock: number; price: number | null; active: boolean;
  qty: number; expired: number; next_expiry: string | null;
};
export type Batch = { id: string; batch_no: string; expiry: string | null; qty: number };
export type Purchase = {
  id: string; supplier: string; invoice_no: string; purchase_date: string; total: number; paid_on: string | null; void_reason: string | null;
};
export type Recurring = { id: string; category: string; note: string; amount: number; active: boolean };
export type Expense = {
  id: string; category: string; note: string; amount: number; mode: string; spent_on: string;
  recurring_id: string | null; recurring_month: string | null;
};

export const billRow = "id, number, bill_date, patient_id, patient_name, total, due, cancelled_at";
