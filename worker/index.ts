interface Env {
  DB: D1Database
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

const txColumns =
  'id, type, amount, category, note, description, created_at, account_id, from_account_id, to_account_id'

function json(data: unknown, init: ResponseInit = {}) {
  return Response.json(data, { ...init, headers: { ...corsHeaders, ...init.headers } })
}

async function body<T>(request: Request): Promise<T> {
  return request.json()
}

async function one(env: Env, sql: string, params: unknown[] = []) {
  return env.DB.prepare(sql).bind(...params).first()
}

async function data(env: Env) {
  const [accounts, categories, transactions] = await Promise.all([
    env.DB.prepare('SELECT id, name, opening_balance FROM accounts ORDER BY name').all(),
    env.DB.prepare('SELECT id, name FROM categories ORDER BY name').all(),
    env.DB.prepare(`SELECT ${txColumns} FROM transactions`).all(),
  ])
  return {
    accounts: accounts.results,
    categories: categories.results,
    transactions: transactions.results,
  }
}

async function upsertTransaction(request: Request, env: Env) {
  const p = await body<Record<string, unknown>>(request)
  await env.DB.prepare(
    `INSERT INTO transactions (${txColumns})
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       type=excluded.type, amount=excluded.amount, category=excluded.category,
       note=excluded.note, description=excluded.description, created_at=excluded.created_at,
       account_id=excluded.account_id, from_account_id=excluded.from_account_id,
       to_account_id=excluded.to_account_id`,
  )
    .bind(
      p.id,
      p.type,
      p.amount,
      p.category,
      p.note ?? '',
      p.description ?? '',
      p.created_at,
      p.account_id ?? null,
      p.from_account_id ?? null,
      p.to_account_id ?? null,
    )
    .run()
  return json(await one(env, `SELECT ${txColumns} FROM transactions WHERE id = ?`, [p.id]))
}

async function deleteTransactions(request: Request, env: Env) {
  const { ids } = await body<{ ids: string[] }>(request)
  if (!ids?.length) return json({ deleted: 0 })
  await env.DB.batch(ids.map((id) => env.DB.prepare('DELETE FROM transactions WHERE id = ?').bind(id)))
  return json({ deleted: ids.length })
}

async function upsertAccount(request: Request, env: Env) {
  const p = await body<Record<string, unknown>>(request)
  await env.DB.prepare(
    `INSERT INTO accounts (id, name, opening_balance)
     VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, opening_balance=excluded.opening_balance`,
  )
    .bind(p.id, p.name, p.opening_balance)
    .run()
  return json(await one(env, 'SELECT id, name, opening_balance FROM accounts WHERE id = ?', [p.id]))
}

async function deleteAccount(request: Request, env: Env) {
  const { id } = await body<{ id: string }>(request)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM transactions WHERE account_id = ? OR from_account_id = ? OR to_account_id = ?').bind(id, id, id),
    env.DB.prepare('DELETE FROM accounts WHERE id = ?').bind(id),
  ])
  return json({ id })
}

async function upsertCategory(request: Request, env: Env) {
  const p = await body<Record<string, unknown>>(request)
  const previousName = typeof p.previousName === 'string' ? p.previousName : ''
  if (previousName && previousName !== p.name) {
    await env.DB.prepare('UPDATE transactions SET category = ? WHERE category = ?').bind(p.name, previousName).run()
  }
  await env.DB.prepare(
    `INSERT INTO categories (id, name)
     VALUES (?, ?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name`,
  )
    .bind(p.id, p.name)
    .run()
  return json(await one(env, 'SELECT id, name FROM categories WHERE id = ?', [p.id]))
}

async function deleteCategory(request: Request, env: Env) {
  const { id, name } = await body<{ id: string; name: string }>(request)
  await env.DB.batch([
    env.DB.prepare('UPDATE transactions SET category = ? WHERE category = ?').bind('Uncategorized', name),
    env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(id),
  ])
  return json({ id })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })
    const url = new URL(request.url)
    try {
      if (request.method === 'GET' && url.pathname === '/api/data') return json(await data(env))
      if (url.pathname === '/api/transactions') {
        if (request.method === 'POST' || request.method === 'PUT') return upsertTransaction(request, env)
        if (request.method === 'DELETE') return deleteTransactions(request, env)
      }
      if (url.pathname === '/api/accounts') {
        if (request.method === 'POST' || request.method === 'PUT') return upsertAccount(request, env)
        if (request.method === 'DELETE') return deleteAccount(request, env)
      }
      if (url.pathname === '/api/categories') {
        if (request.method === 'POST' || request.method === 'PUT') return upsertCategory(request, env)
        if (request.method === 'DELETE') return deleteCategory(request, env)
      }
      return json({ error: 'Not found' }, { status: 404 })
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : 'Server error' }, { status: 500 })
    }
  },
}
