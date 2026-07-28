# Cloudflare D1 Migration

Supabase was not modified. It remains the rollback database.

Cloudflare resources:
- Worker API: `https://expense-manager2-api.abhishek-nitj-002-1.workers.dev`
- D1 database: `expense-manager2`
- D1 database ID: `23836278-3ac6-4ea7-ac61-422ee027d83f`

Production builds use Cloudflare when `.env.production` contains:

```env
VITE_DATA_API_URL=https://expense-manager2-api.abhishek-nitj-002-1.workers.dev
```

Rollback:
1. Remove `VITE_DATA_API_URL` from `.env.production`.
2. Rebuild/redeploy the frontend.
3. The app will use the existing Supabase client again.

Refresh D1 from Supabase:

```sh
node scripts/export-supabase-to-d1-sql.mjs scripts/d1/supabase-export.sql
npx wrangler d1 execute expense-manager2 --remote --file=scripts/d1/supabase-export.sql
```
