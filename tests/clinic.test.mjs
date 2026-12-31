import assert from "node:assert/strict";
import { before, test } from "node:test";
import { as, database } from "./setup.mjs";

let db, clinic, doctor, desk, outsider, patient, consult, oil, today;
const one = async (user, sql, params) => (await as(db, user, sql, params))[0];
const uuid = () => crypto.randomUUID();
const bill = (user, p) => one(user, "select create_bill($1) id", [{ request_id: uuid(), mode: "cash", ...p }]).then((r) => r.id);
const stock = (p) => as(db, doctor, "select add_stock($1)", [{ request_id: uuid(), supplier: "Supplier", paid: true, mode: "bank", ...p }]);
const left = async () => Number((await one(doctor, "select qty from stock_levels where id = $1", [oil])).qty);
const getBill = (id) => one(doctor, "select * from bills where id = $1", [id]);

before(async () => {
  db = await database();
  clinic = (await db.query("select id from clinics")).rows[0].id;
  today = (await db.query("select app.today()::text d")).rows[0].d;
  const user = async (email) => (await db.query("insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id", [email])).rows[0].id;
  doctor = await user("doctor@example.com"); // account first, then staff
  await db.query("insert into staff (clinic_id, email, name, role) values ($1, 'doctor@example.com', 'Doctor', 'doctor')", [clinic]);
  await as(db, doctor, "insert into staff (email, name, role) values ('desk@example.com', 'Desk', 'receptionist')"); // staff first, then account
  desk = await user("desk@example.com");
  outsider = await user("outsider@example.com");
  patient = (await one(desk, "insert into patients (name, phone) values ('Test Patient', '9000000001') returning id")).id;
  consult = (await one(doctor, "update items set price = 300 where name = 'Follow-up consultation' returning id")).id;
  oil = (await one(doctor, "insert into items (kind, name, unit, price, low_stock) values ('medicine', 'Test oil', 'bottle', 150, 5) returning id")).id;
  await stock({ lines: [
    { item_id: oil, batch_no: "LATE", expiry: "2099-12-31", qty: 10, cost: 1000 },
    { item_id: oil, batch_no: "SOON", expiry: "2098-12-31", qty: 4, cost: 400 },
    { item_id: oil, batch_no: "OLD", expiry: "2020-01-31", qty: 7, cost: 0 },
  ] });
});

test("a bill takes the next number, the payment and the stock together, earliest expiry first", async () => {
  const id = await bill(desk, { patient_id: patient, discount: 50, paid: 500, lines: [{ item_id: consult, qty: 1, price: 300 }, { item_id: oil, qty: 6, price: 150 }] });
  const b = await getBill(id);
  assert.match(b.number, /^AHC\/\d\d-\d\d\/0001$/);
  assert.deepEqual([b.total, b.paid, b.due].map(Number), [1150, 500, 650]);
  assert.equal(await left(), 8);
  const batches = await as(db, doctor, "select batch_no, qty from batches order by batch_no");
  assert.deepEqual(batches.map((x) => [x.batch_no, Number(x.qty)]), [["LATE", 8], ["OLD", 7], ["SOON", 0]]);

  await assert.rejects(as(db, desk, "select add_payment($1, 651, 'upi', $2)", [id, uuid()]), /up to the balance/);
  const request = uuid();
  for (let i = 0; i < 2; i++) await as(db, desk, "select add_payment($1, 650, 'upi', $2)", [id, request]);
  assert.equal(Number((await getBill(id)).due), 0);

  await assert.rejects(as(db, desk, "select cancel_bill($1, 'Mistake', 'cash')", [id]), /does not allow/);
  await as(db, doctor, "select cancel_bill($1, 'Mistake', 'cash')", [id]);
  assert.equal(await left(), 14);
  assert.equal(Number((await one(doctor, "select sum(amount) s from payments where bill_id = $1", [id])).s), 0);
  await assert.rejects(as(db, doctor, "select cancel_bill($1, 'Again', 'cash')", [id]), /already cancelled/);
  assert.equal(await left(), 14);
});

test("a failed bill changes nothing and uses no number", async () => {
  await assert.rejects(bill(desk, { patient_id: patient, lines: [{ item_id: consult, qty: 1, price: 300 }, { item_id: oil, qty: 15, price: 150 }] }), /14 left, 15 needed/);
  await assert.rejects(bill(desk, { lines: [{ item_id: consult, qty: 1, price: 300 }] }), /Choose a patient/);
  await assert.rejects(bill(desk, { patient_id: patient, lines: [{ item_id: consult, qty: 1 }] }), /price/);
  await assert.rejects(bill(desk, { patient_id: patient, discount: 301, lines: [{ item_id: consult, qty: 1, price: 300 }] }), /discount/);
  await assert.rejects(bill(desk, { patient_id: patient, lines: [{ item_id: oil, qty: -1, price: 150 }, { item_id: consult, qty: 1, price: 300 }] }), /quantity/);
  assert.equal(await left(), 14);
  const request_id = uuid(), p = { request_id, patient_id: patient, lines: [{ item_id: consult, qty: 1, price: 300 }] };
  const id = await bill(desk, p);
  assert.equal(await bill(desk, p), id, "the same request returns the same bill");
  assert.match((await getBill(id)).number, /0002$/);
});

test("bill numbers restart in April", async () => {
  const number = async (bill_date) => (await getBill(await bill(doctor, { patient_id: patient, bill_date, lines: [{ item_id: consult, qty: 1, price: 0 }] }))).number;
  assert.equal(await number("2025-03-31"), "AHC/24-25/0001");
  assert.equal(await number("2025-04-01"), "AHC/25-26/0001");
  assert.equal(await number("2026-01-15"), "AHC/25-26/0002");
  await assert.rejects(number("2099-01-01"), /future/);
});

test("clinic use, counts, opening stock and wrong purchases keep the stock right", async () => {
  await as(db, desk, "select use_stock($1, 1.5, 'Abhyanga')", [oil]);
  assert.equal(await left(), 12.5);
  const late = (await one(doctor, "select id from batches where batch_no = 'LATE'")).id;
  await as(db, doctor, "select count_stock($1, 9, 'One broken')", [late]);
  const request_id = uuid();
  const before = await left();
  for (let i = 0; i < 2; i++) await stock({ request_id, opening: true, lines: [{ item_id: oil, batch_no: "OPEN", qty: 3 }] });
  assert.equal(await left(), before + 3);
  await stock({ supplier: "Wrong", lines: [{ item_id: oil, qty: 5, cost: 999 }] });
  const wrong = (await one(doctor, "select id from purchases where supplier = 'Wrong'")).id;
  await as(db, doctor, "select void_purchase($1, 'Typed twice')", [wrong]);
  assert.equal(await left(), before + 3);
  const used = (await one(doctor, "select id from purchases where supplier = 'Supplier' limit 1")).id;
  await assert.rejects(as(db, doctor, "select void_purchase($1, 'x')", [used]), /already been sold/);
  const drift = await db.query("select b.id from batches b join stock_moves m on m.batch_id = b.id group by b.id having b.qty <> sum(m.qty)");
  assert.equal(drift.rows.length, 0, "every batch equals the sum of its movements");
});

test("the month report counts only money that moved", async () => {
  const rent = (await one(doctor, "insert into recurring_expenses (category, amount) values ('Rent', 5000) returning id")).id;
  const month = today.slice(0, 8) + "01";
  const confirm = () => as(db, doctor, "insert into expenses (category, amount, mode, recurring_id, recurring_month) values ('Rent', 5000, 'bank', $1, $2)", [rent, month]);
  await confirm();
  await assert.rejects(confirm(), /duplicate/);
  await stock({ supplier: "Credit", paid: false, lines: [{ item_id: oil, qty: 1, cost: 77 }] });
  const { r } = await one(doctor, "select month_report($1) r", [today]);
  assert.equal(r.expenses.Rent, 5000);
  assert.equal(r.purchases, 1400);
  assert.equal(r.owed_suppliers, 77);
  assert.equal(r.received.upi, 650);
  assert.equal(r.received.cash, -650);
  assert.equal(r.refunds, 1150);
});

test("each login sees and changes only what it should", async () => {
  await assert.rejects(as(db, null, "select * from patients"), /permission denied/);
  await assert.rejects(as(db, null, "select today_summary()"), /permission denied/);
  for (const t of ["clinics", "staff", "patients", "items", "bills", "bill_lines", "payments", "purchases", "batches", "stock_moves", "expenses", "stock_levels"])
    assert.equal((await as(db, outsider, `select * from ${t}`)).length, 0, t);
  await assert.rejects(bill(outsider, { lines: [{ item_id: consult, qty: 1, price: 1 }] }), /does not allow/);

  assert.equal((await as(db, desk, "select * from expenses")).length, 0);
  await assert.rejects(as(db, desk, "select month_report(current_date)"), /does not allow/);
  assert.equal((await as(db, desk, "update items set price = 1 returning id")).length, 0);
  assert.equal((await as(db, desk, "update staff set role = 'doctor' returning id")).length, 0);
  await assert.rejects(as(db, desk, "insert into staff (email, name, role) values ('x@example.com', 'X', 'doctor')"), /row-level security/);
  for (const sql of ["update bills set discount = 0", "delete from bills", "update batches set qty = 100", "delete from payments", "insert into payments (amount) values (1)"])
    await assert.rejects(as(db, doctor, sql), /permission denied/, sql);
  assert.equal((await as(db, doctor, "update staff set active = false where role = 'doctor' returning id")).length, 0, "no self lock-out");

  await as(db, doctor, "update staff set active = false where role = 'receptionist'");
  assert.equal((await as(db, desk, "select * from patients")).length, 0, "a switched-off login loses access at once");
});

test("a second clinic is separate", async () => {
  const other = (await db.query("insert into clinics (name, bill_prefix) values ('Other', 'OTH') returning id")).rows[0].id;
  const u = (await db.query("insert into auth.users (email, email_confirmed_at) values ('o@example.com', now()) returning id")).rows[0].id;
  await db.query("insert into staff (clinic_id, email, name, role) values ($1, 'o@example.com', 'O', 'doctor')", [other]);
  assert.equal((await as(db, u, "select * from patients")).length, 0);
  await assert.rejects(bill(u, { patient_id: patient, lines: [{ item_id: consult, qty: 1, price: 1 }] }), /Patient not found/);
  await assert.rejects(bill(u, { paid: 1, lines: [{ item_id: consult, qty: 1, price: 1 }] }), /no longer available/);
  await assert.rejects(as(db, u, "select use_stock($1, 1, '')", [oil]), /not found/);
  await assert.rejects(as(db, u, "insert into staff (clinic_id, email, name, role) values ($1, 'p@example.com', 'P', 'doctor')", [clinic]), /row-level security/);
});
