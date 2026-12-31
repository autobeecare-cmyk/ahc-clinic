import type { NextConfig } from "next";

// The app is plain files that talk to Supabase from the browser, so any host can serve it.
// The access rules live in the database (supabase/migrations), not here.
const config: NextConfig = { output: "export", trailingSlash: true };

export default config;
