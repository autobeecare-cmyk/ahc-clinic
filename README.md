# AHC clinic desk

Billing, medicine stock and monthly expenses for Ancient Health Care. Next.js and TypeScript in the browser, Supabase (Postgres) for data and logins. It is separate from the public website.

## First login

1. In [Supabase](https://supabase.com/dashboard/project/qeqlrmnnntiwjqmkramm/auth/users), open Authentication, Users, Add user, Create new user. Enter the doctor's email and a strong password, and tick Auto Confirm User.
2. In the SQL Editor, run this with the same email and the doctor's name:

       insert into staff (clinic_id, email, name, role)
       select id, lower('EMAIL'), 'NAME', 'doctor' from clinics;

3. In Authentication, Sign In / Providers, turn off "Allow new users to sign up".

Later staff need no SQL: add them in Settings in the app, then create their login as in step 1.

## Run it

    npm install
    npm run dev        # http://localhost:3000
    npm test           # checks the database rules in a throwaway Postgres
    npm run build      # writes the finished app to /out, for any web host

## Put it online

The address will be `app.ancienthealthcare.in`, on Cloudflare Pages.

1. In Cloudflare, open Workers & Pages and create a Pages project from this GitHub repository. Build command `npm run build`, output folder `out`.
2. In that project, open Custom domains and add `app.ancienthealthcare.in`.
3. Then, where the domain's DNS is managed, add a CNAME record named `app` that points to the project's `.pages.dev` address. Do step 2 first, or the address shows an error.

Every push to `main` then updates the live app.

## Before the first real bill

- Enter the fees and medicines in Fees, then the shelf count in Stock, Opening stock.
- Add the street address and PIN code in Settings. They print on every bill.
- Move the Supabase project to a paid plan. The free plan has no automatic backups and pauses after a week without use.
- Bills carry no GST because the clinic is not registered. If that changes, GST must be added before the first bill after registration.

## How it is built

- Every table has a `clinic_id`, so a second branch is a new row in `clinics`, not a new system. One login belongs to one clinic.
- What a role may do is data, in `role_permissions`: `bill`, `cancel`, `stock`, `fees`, `money`, `settings`. The database enforces it. Hiding a menu link in the app is only a convenience. A new role also needs adding to the check on `staff.role` and to `Role` in `lib/db.ts`.
- Bills, payments and stock change only through database functions such as `create_bill`. Each one saves everything or nothing, and gives the same answer if the same request arrives twice.
- Bill numbers run in order without gaps and restart every April, for example `AHC/26-27/0001`. Bills are cancelled, never deleted.
- Stock is held in batches. Sales and treatment use take the batch that expires first, and never an expired one. `stock_moves` keeps the history.
- Change the database with a new file in `supabase/migrations`. Do not edit a file that has already been applied.

`.env` holds the project address and the publishable key. Both are public by design. Never add a `service_role` or secret key.
