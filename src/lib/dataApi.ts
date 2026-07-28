export type AccountRow = {
  id: string
  name: string
  opening_balance: number | string
}

export type CategoryRow = {
  id: string
  name: string
}

export type TransactionRow = {
  id: string
  type: 'income' | 'expense' | 'transfer'
  amount: number | string
  category: string
  note: string | null
  description: string | null
  created_at: string
  account_id: string | null
  from_account_id: string | null
  to_account_id: string | null
}

type StoredRows = {
  accounts: AccountRow[]
  categories: CategoryRow[]
  transactions: TransactionRow[]
}

const apiUrl = import.meta.env.VITE_DATA_API_URL?.replace(/\/$/, '') ?? ''

async function getSupabase() {
  const { isSupabaseConfigured, supabase } = await import('./supabase')
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured.')
  return supabase
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error ?? 'Cloudflare API request failed.')
  return data as T
}

async function fetchSupabaseData(): Promise<StoredRows> {
  const supabase = await getSupabase()
  const [accountsResult, categoriesResult] = await Promise.all([
    supabase.from('accounts').select('id, name, opening_balance').order('name'),
    supabase.from('categories').select('id, name').order('name'),
  ])
  if (accountsResult.error) throw accountsResult.error
  if (categoriesResult.error) throw categoriesResult.error

  const transactions: TransactionRow[] = []
  const pageSize = 1000
  let from = 0
  while (true) {
    const { data: batch, error } = await supabase
      .from('transactions')
      .select('id, type, amount, category, note, description, created_at, account_id, from_account_id, to_account_id')
      .range(from, from + pageSize - 1)
    if (error) throw error
    const rows = (batch as TransactionRow[]) ?? []
    transactions.push(...rows)
    if (rows.length < pageSize) break
    from += pageSize
  }

  return {
    accounts: accountsResult.data as AccountRow[],
    categories: categoriesResult.data as CategoryRow[],
    transactions,
  }
}

export const dataApi = {
  source: apiUrl ? 'Cloudflare D1' : 'Supabase',
  fetchData: () => (apiUrl ? request<StoredRows>('/api/data') : fetchSupabaseData()),
  saveTransaction: (payload: TransactionRow) =>
    apiUrl
      ? request<TransactionRow>('/api/transactions', { method: 'PUT', body: JSON.stringify(payload) })
      : getSupabase().then((supabase) =>
          supabase
            .from('transactions')
            .upsert(payload)
            .select('id, type, amount, category, note, description, created_at, account_id, from_account_id, to_account_id')
            .single()
            .then(({ data, error }) => {
              if (error) throw error
              return data as TransactionRow
            }),
        ),
  deleteTransactions: async (ids: string[]) => {
    if (apiUrl) return request<{ deleted: number }>('/api/transactions', { method: 'DELETE', body: JSON.stringify({ ids }) })
    const supabase = await getSupabase()
    const { error } = await supabase.from('transactions').delete().in('id', ids)
    if (error) throw error
    return { deleted: ids.length }
  },
  saveAccount: (payload: AccountRow) =>
    apiUrl
      ? request<AccountRow>('/api/accounts', { method: 'PUT', body: JSON.stringify(payload) })
      : getSupabase().then((supabase) =>
          supabase
            .from('accounts')
            .upsert(payload)
            .select('id, name, opening_balance')
            .single()
            .then(({ data, error }) => {
              if (error) throw error
              return data as AccountRow
            }),
        ),
  deleteAccount: async (id: string) => {
    if (apiUrl) return request<{ id: string }>('/api/accounts', { method: 'DELETE', body: JSON.stringify({ id }) })
    const supabase = await getSupabase()
    const { error: transactionError } = await supabase
      .from('transactions')
      .delete()
      .or(`account_id.eq.${id},from_account_id.eq.${id},to_account_id.eq.${id}`)
    if (transactionError) throw transactionError
    const { error } = await supabase.from('accounts').delete().eq('id', id)
    if (error) throw error
    return { id }
  },
  saveCategory: (payload: CategoryRow & { previousName?: string }) =>
    apiUrl
      ? request<CategoryRow>('/api/categories', { method: 'PUT', body: JSON.stringify(payload) })
      : (async () => {
          const supabase = await getSupabase()
          if (payload.previousName && payload.previousName !== payload.name) {
            const { error } = await supabase.from('transactions').update({ category: payload.name }).eq('category', payload.previousName)
            if (error) throw error
          }
          const { data, error } = await supabase.from('categories').upsert({ id: payload.id, name: payload.name }).select('id, name').single()
          if (error) throw error
          return data as CategoryRow
        })(),
  deleteCategory: async (payload: CategoryRow) => {
    if (apiUrl) return request<{ id: string }>('/api/categories', { method: 'DELETE', body: JSON.stringify(payload) })
    const supabase = await getSupabase()
    const { error: transactionError } = await supabase.from('transactions').update({ category: 'Uncategorized' }).eq('category', payload.name)
    if (transactionError) throw transactionError
    const { error } = await supabase.from('categories').delete().eq('id', payload.id)
    if (error) throw error
    return { id: payload.id }
  },
}
