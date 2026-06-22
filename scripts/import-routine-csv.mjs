import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const [csvPathArg] = process.argv.slice(2)

if (!csvPathArg) {
  console.error('Usage: node scripts/import-routine-csv.mjs <csv-path>')
  process.exit(1)
}

const supabaseUrl = process.env.SUPABASE_URL ?? 'https://wwuaglremdsfgipzpfyt.supabase.co'
const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_UDuIJcVXeZNhwelCweFIHw_Jd8IkD28'

const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
})

const openingBalancesPath = path.resolve(path.dirname(new URL(import.meta.url).pathname), 'account-opening-balances.json')

function parseCsvLine(line) {
  const cells = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]

    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
      continue
    }

    if (char === ',' && !inQuotes) {
      cells.push(current)
      current = ''
      continue
    }

    current += char
  }

  cells.push(current)
  return cells
}

function parseCsv(rawText) {
  return rawText
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map(parseCsvLine)
}

function normalizeCell(value) {
  return value.trim()
}

function loadOpeningBalances() {
  if (!fs.existsSync(openingBalancesPath)) {
    return {}
  }

  const raw = JSON.parse(fs.readFileSync(openingBalancesPath, 'utf8'))
  return Object.fromEntries(
    Object.entries(raw).map(([name, value]) => [name, Number(value) || 0]),
  )
}

function detectCsvFormat(header) {
  if (header.length === 10 && header[0] === 'Account' && header[1] === 'Category' && header[4] === 'Income/Expense') {
    return {
      typeIndex: 4,
      amountIndex: 6,
      dateIndex: 9,
      descriptionIndex: 5,
    }
  }

  if (header.length === 9 && header[0] === 'Account' && header[1] === 'Category' && header[4] === 'Income/Expense') {
    return {
      typeIndex: 4,
      amountIndex: 5,
      dateIndex: 8,
      descriptionIndex: null,
    }
  }

  throw new Error('Unexpected CSV format.')
}

function toIsoWithSequence(dateText, sequence) {
  const [dayText, monthText, yearText] = dateText.split('-')
  const monthLookup = {
    Jan: 0,
    Feb: 1,
    Mar: 2,
    Apr: 3,
    May: 4,
    Jun: 5,
    Jul: 6,
    Aug: 7,
    Sep: 8,
    Oct: 9,
    Nov: 10,
    Dec: 11,
  }

  const day = Number.parseInt(dayText, 10)
  const month = monthLookup[monthText]
  const year = Number.parseInt(yearText, 10)
  return new Date(Date.UTC(year, month, day, 12, 0, sequence)).toISOString()
}

function chunk(items, size) {
  const chunks = []
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size))
  }
  return chunks
}

async function insertInChunks(table, rows, size = 500) {
  for (const batch of chunk(rows, size)) {
    const { error } = await supabase.from(table).insert(batch)
    if (error) {
      throw error
    }
  }
}

async function main() {
  const csvPath = path.resolve(csvPathArg)
  const rawText = fs.readFileSync(csvPath, 'utf8')
  const rows = parseCsv(rawText)

  if (rows.length < 2) {
    throw new Error('CSV is empty.')
  }

  const header = rows[0]
  const csvFormat = detectCsvFormat(header)
  const dataRows = rows.slice(1)
  const sequenceByDate = new Map()
  const accountNames = new Set()
  const categoryNames = new Set()
  const transactions = []
  const openingBalances = loadOpeningBalances()

  for (const row of dataRows) {
    const sourceAccount = normalizeCell(row[0] ?? '')
    const category = normalizeCell(row[1] ?? '')
    const note = normalizeCell(row[2] ?? '')
    const typeText = normalizeCell(row[csvFormat.typeIndex] ?? '')
    const description =
      csvFormat.descriptionIndex === null ? '' : normalizeCell(row[csvFormat.descriptionIndex] ?? '')
    const amount = Number.parseFloat(normalizeCell(row[csvFormat.amountIndex] ?? '0'))
    const dateText = normalizeCell(row[csvFormat.dateIndex] ?? '')

    if (!sourceAccount || !typeText || !dateText || !Number.isFinite(amount) || amount < 0) {
      continue
    }

    accountNames.add(sourceAccount)
    const sequence = sequenceByDate.get(dateText) ?? 0
    sequenceByDate.set(dateText, sequence + 1)
    const createdAt = toIsoWithSequence(dateText, sequence)

    if (typeText === 'Transfer-Out') {
      if (!category) {
        continue
      }

      accountNames.add(category)
      transactions.push({
        id: crypto.randomUUID(),
        type: 'transfer',
        amount,
        category: 'Transfer',
        note,
        description,
        created_at: createdAt,
        sourceAccount,
        destinationAccount: category,
      })
      continue
    }

    categoryNames.add(category)
    transactions.push({
      id: crypto.randomUUID(),
      type: typeText.toLowerCase() === 'income' ? 'income' : 'expense',
      amount,
      category,
      note,
      description,
      created_at: createdAt,
      sourceAccount,
      destinationAccount: null,
    })
  }

  const accountIdByName = new Map()
  const accounts = Array.from(accountNames)
    .sort((left, right) => left.localeCompare(right))
    .map((name) => {
      const id = crypto.randomUUID()
      accountIdByName.set(name, id)
      return {
        id,
        name,
        opening_balance: openingBalances[name] ?? 0,
      }
    })

  const categories = Array.from(categoryNames)
    .sort((left, right) => left.localeCompare(right))
    .map((name) => ({
      id: crypto.randomUUID(),
      name,
    }))

  const normalizedTransactions = transactions.map((transaction) => ({
    id: transaction.id,
    type: transaction.type,
    amount: transaction.amount,
    category: transaction.category || 'Uncategorized',
    note: transaction.note,
    description: transaction.description,
    created_at: transaction.created_at,
    account_id: transaction.type === 'transfer' ? null : accountIdByName.get(transaction.sourceAccount) ?? null,
    from_account_id: transaction.type === 'transfer' ? accountIdByName.get(transaction.sourceAccount) ?? null : null,
    to_account_id: transaction.type === 'transfer' ? accountIdByName.get(transaction.destinationAccount) ?? null : null,
  }))

  const { error: clearTransactionsError } = await supabase.from('transactions').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  if (clearTransactionsError) {
    throw clearTransactionsError
  }

  const { error: clearCategoriesError } = await supabase.from('categories').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  if (clearCategoriesError) {
    throw clearCategoriesError
  }

  const { error: clearAccountsError } = await supabase.from('accounts').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  if (clearAccountsError) {
    throw clearAccountsError
  }

  await insertInChunks('accounts', accounts)
  await insertInChunks('categories', categories)
  await insertInChunks('transactions', normalizedTransactions)

  console.log(
    JSON.stringify(
      {
        importedAccounts: accounts.length,
        importedCategories: categories.length,
        importedTransactions: normalizedTransactions.length,
      },
      null,
      2,
    ),
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
