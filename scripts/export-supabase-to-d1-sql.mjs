import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const out = process.argv[2] ?? 'scripts/d1/supabase-export.sql'
const supabase = createClient(
  process.env.SUPABASE_URL ?? 'https://wwuaglremdsfgipzpfyt.supabase.co',
  process.env.SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_UDuIJcVXeZNhwelCweFIHw_Jd8IkD28',
  { auth: { persistSession: false, autoRefreshToken: false } },
)

const q = (v) => (v === null || v === undefined ? 'NULL' : `'${String(v).replaceAll("'", "''")}'`)

async function all(table, columns) {
  const rows = []
  let from = 0
  while (true) {
    const { data, error } = await supabase.from(table).select(columns).range(from, from + 999)
    if (error) throw error
    rows.push(...data)
    if (data.length < 1000) return rows
    from += 1000
  }
}

const accounts = await all('accounts', 'id, name, opening_balance, created_at')
const categories = await all('categories', 'id, name, created_at')
const transactions = await all(
  'transactions',
  'id, type, amount, category, note, description, created_at, account_id, from_account_id, to_account_id',
)

const lines = [
  'DELETE FROM transactions;',
  'DELETE FROM categories;',
  'DELETE FROM accounts;',
  ...accounts.map((r) => `INSERT INTO accounts (id,name,opening_balance,created_at) VALUES (${q(r.id)},${q(r.name)},${Number(r.opening_balance)},${q(r.created_at)});`),
  ...categories.map((r) => `INSERT INTO categories (id,name,created_at) VALUES (${q(r.id)},${q(r.name)},${q(r.created_at)});`),
  ...transactions.map(
    (r) =>
      `INSERT INTO transactions (id,type,amount,category,note,description,created_at,account_id,from_account_id,to_account_id) VALUES (${q(r.id)},${q(r.type)},${Number(r.amount)},${q(r.category)},${q(r.note ?? '')},${q(r.description ?? '')},${q(r.created_at)},${q(r.account_id)},${q(r.from_account_id)},${q(r.to_account_id)});`,
  ),
  '',
]

fs.writeFileSync(out, lines.join('\n'))
console.log(`Exported ${accounts.length} accounts, ${categories.length} categories, ${transactions.length} transactions to ${out}`)
