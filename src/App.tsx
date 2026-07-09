import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import { isSupabaseConfigured, supabase } from './lib/supabase'

type TransactionType = 'income' | 'expense' | 'transfer'
type View = 'transactions' | 'accounts' | 'reports'
type ReportMode = 'all' | 'course'
type EditorMode = 'create' | 'edit'
type AccountTarget = 'account' | 'from' | 'to'
type ComposerPanel = 'accounts' | 'categories' | null
type SearchFilterKind = 'note' | 'account' | 'category'

type Account = {
  id: string
  name: string
  openingBalance: number
}

type Category = {
  id: string
  name: string
}

type Transaction = {
  id: string
  type: TransactionType
  amount: number
  category: string
  note: string
  description: string
  createdAt: string
  accountId?: string
  fromAccountId?: string
  toAccountId?: string
}

type Draft = {
  id: string | null
  mode: EditorMode
  type: TransactionType
  createdAt: string
  date: string
  accountId: string
  fromAccountId: string
  toAccountId: string
  category: string
  amount: string
  note: string
  description: string
}

type SearchFilter = {
  kind: SearchFilterKind
  value: string
}

type AccountDraft = {
  id: string | null
  name: string
  openingBalance: string
  mode: EditorMode
}

type CategoryDraft = {
  id: string | null
  name: string
  mode: EditorMode
}

type StoredData = {
  accounts: Account[]
  categories: Category[]
  transactions: Transaction[]
}

type AccountRow = {
  id: string
  name: string
  opening_balance: number | string
}

type CategoryRow = {
  id: string
  name: string
}

type TransactionRow = {
  id: string
  type: TransactionType
  amount: number | string
  category: string
  note: string | null
  description: string | null
  created_at: string
  account_id: string | null
  from_account_id: string | null
  to_account_id: string | null
}

const emptyData: StoredData = {
  accounts: [],
  categories: [],
  transactions: [],
}

const emptyDraft: Draft = {
  id: null,
  mode: 'create',
  type: 'expense',
  createdAt: new Date().toISOString(),
  date: '',
  accountId: '',
  fromAccountId: '',
  toAccountId: '',
  category: '',
  amount: '',
  note: '',
  description: '',
}

const emptyAccountDraft: AccountDraft = {
  id: null,
  name: '',
  openingBalance: '',
  mode: 'create',
}

const emptyCategoryDraft: CategoryDraft = {
  id: null,
  name: '',
  mode: 'create',
}

const emptySearchFilter: SearchFilter | null = null

const preferredAccountOrder = [
  'ICICI Bank',
  'ICICI CC',
  'CASH',
  'PNB',
  'HDFC',
  'Mutual Fund',
  'My idfc',
  'Father idfc',
  'HDFC FLEXI',
]

const composerPreferredAccountOrder = ['ICICI Bank', 'ICICI CC', 'HDFC']
const composerPreferredCategoryOrder = ['Variable Expenses', 'sold excel course']
const soldExcelCourseLabel = 'sold excel course'

type ReportEntry = {
  label: string
  total: number
  type: 'income' | 'expense'
}

type ReportDetailRow = {
  label: string
  amount: number
  createdAt: string
}

type ReportMonth = {
  key: string
  label: string
  income: number
  expense: number
  net: number
  entries: ReportEntry[]
  incomeRows: ReportDetailRow[]
  expenseRows: ReportDetailRow[]
}

type ExpenseSplitMonth = {
  key: string
  label: string
  courseExcelExpense: number
  regularExpense: number
  courseExcelRows: Array<{ label: string; amount: number }>
  regularExpenseRows: Array<{ label: string; amount: number }>
}

type CoursePerformance = {
  totalExpenses: number
  totalIncome: number
  remainingExpenses: number
  expensePercentage: number
  chartBars: Array<{
    label: string
    value: number
    heightPercent: number
    tone: 'income' | 'expense'
  }>
}

type CourseCoverageMonth = ReportMonth
type ReportSectionBase = {
  summary: boolean
  expenseSplit: boolean
  details: boolean
  performance: boolean
}
type ReportSectionAll = ReportSectionBase & {
  coverage: boolean
}
type ReportSectionsState = {
  all: ReportSectionAll
  course: ReportSectionBase
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(value)
}

function parseMoneyInput(value: string) {
  const cleaned = value
    .trim()
    .replace(/[,\s₹$£€¥]/g, '')
    .replace(/[^\d.-]/g, '')

  if (!cleaned) {
    return NaN
  }

  const negative = cleaned.startsWith('-')
  const unsigned = cleaned.replace(/-/g, '')
  const [wholePart, ...fractionParts] = unsigned.split('.')
  const normalized = fractionParts.length > 0 ? `${wholePart}.${fractionParts.join('')}` : wholePart
  const parsed = Number.parseFloat(normalized)

  return negative ? -parsed : parsed
}

function formatPercentage(value: number) {
  return `${value.toFixed(2)}%`
}

function formatDateInputValue(iso: string) {
  const date = new Date(iso)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function combineDateWithSourceTime(dateValue: string, sourceIso: string) {
  if (!dateValue) {
    return sourceIso
  }

  const source = new Date(sourceIso)
  const hours = String(source.getHours()).padStart(2, '0')
  const minutes = String(source.getMinutes()).padStart(2, '0')
  const seconds = String(source.getSeconds()).padStart(2, '0')
  return new Date(`${dateValue}T${hours}:${minutes}:${seconds}`).toISOString()
}

function formatDaySummary(iso: string) {
  const date = new Date(iso)
  return {
    day: new Intl.DateTimeFormat('en-GB', { day: '2-digit' }).format(date),
    weekday: new Intl.DateTimeFormat('en-IN', { weekday: 'short' }).format(date),
    monthYear: new Intl.DateTimeFormat('en-IN', { month: '2-digit', year: 'numeric' }).format(date),
  }
}

function isSameMonth(date: Date, basis: Date) {
  return date.getFullYear() === basis.getFullYear() && date.getMonth() === basis.getMonth()
}

function monthStart(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1)
}

function addMonths(date: Date, offset: number) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1)
}

function formatMonthTitle(date: Date) {
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
  }).format(date)
}

function isCourseExpenseLabel(label: string) {
  return label.trim().toLowerCase().startsWith('course excel')
}

function isCourseIncomeTransaction(transaction: Transaction) {
  return transaction.category.trim().toLowerCase() === soldExcelCourseLabel
}

function shouldMirrorNoteToCategory(category: string) {
  return category.trim().toLowerCase() === soldExcelCourseLabel
}

function normalizeReportLabel(transaction: Transaction) {
  return transaction.note.trim() || transaction.category.trim() || 'Uncategorized'
}

function buildGroupedReportRows(rows: ReportDetailRow[]) {
  const totals = new Map<string, number>()

  for (const row of rows) {
    totals.set(row.label, (totals.get(row.label) ?? 0) + row.amount)
  }

  return Array.from(totals.entries())
    .map(([label, amount]) => ({ label, amount }))
    .sort((left, right) => right.amount - left.amount || left.label.localeCompare(right.label))
}

function buildMonthlyReportGroups(transactions: Transaction[], mode: ReportMode): ReportMonth[] {
  const buckets = new Map<
    string,
    {
      start: number
      label: string
      income: number
      expense: number
      entries: Map<string, ReportEntry>
      incomeRows: ReportDetailRow[]
      expenseRows: ReportDetailRow[]
    }
  >()

  for (const transaction of transactions) {
    if (transaction.type === 'transfer') {
      continue
    }

    if (mode === 'course') {
      const include =
        (transaction.type === 'expense' && isCourseExpenseLabel(normalizeReportLabel(transaction))) ||
        (transaction.type === 'income' && isCourseIncomeTransaction(transaction))

      if (!include) {
        continue
      }
    }

    const date = new Date(transaction.createdAt)
    const monthDate = monthStart(date)
    const key = monthDate.toISOString().slice(0, 7)
    const label = formatMonthTitle(monthDate)
    const bucket =
      buckets.get(key) ??
      {
        start: monthDate.getTime(),
        label,
        income: 0,
        expense: 0,
        entries: new Map<string, ReportEntry>(),
        incomeRows: [],
        expenseRows: [],
      }

    const amount = transaction.amount
    const rowLabel = normalizeReportLabel(transaction)
    const entryKey = `${transaction.type}:${rowLabel}`

    if (transaction.type === 'income') {
      bucket.income += amount
      bucket.incomeRows.push({ label: rowLabel, amount, createdAt: transaction.createdAt })
    } else {
      bucket.expense += amount
      bucket.expenseRows.push({ label: rowLabel, amount, createdAt: transaction.createdAt })
    }

    const existingEntry = bucket.entries.get(entryKey)
    if (existingEntry) {
      existingEntry.total += amount
    } else {
      bucket.entries.set(entryKey, { label: rowLabel, total: amount, type: transaction.type })
    }

    buckets.set(key, bucket)
  }

  return Array.from(buckets.entries())
    .sort((left, right) => right[1].start - left[1].start)
    .map(([key, bucket]) => ({
      key,
      label: bucket.label,
      income: bucket.income,
      expense: bucket.expense,
      net: bucket.income - bucket.expense,
      entries: Array.from(bucket.entries.values()).sort(
        (left, right) => right.total - left.total || left.label.localeCompare(right.label),
      ),
      incomeRows: [...bucket.incomeRows].sort(
        (left, right) => right.amount - left.amount || new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
      ),
      expenseRows: [...bucket.expenseRows].sort(
        (left, right) => right.amount - left.amount || new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
      ),
    }))
}

function buildExpenseSplitMonths(transactions: Transaction[]): ExpenseSplitMonth[] {
  const buckets = new Map<
    string,
    {
      start: number
      label: string
      courseExcelExpense: number
      regularExpense: number
      courseRows: ReportDetailRow[]
      regularRows: ReportDetailRow[]
    }
  >()

  for (const transaction of transactions) {
    if (transaction.type !== 'expense') {
      continue
    }

    const date = new Date(transaction.createdAt)
    const monthDate = monthStart(date)
    const key = monthDate.toISOString().slice(0, 7)
    const label = formatMonthTitle(monthDate)
    const bucket =
      buckets.get(key) ??
      {
        start: monthDate.getTime(),
        label,
        courseExcelExpense: 0,
        regularExpense: 0,
        courseRows: [],
        regularRows: [],
      }

    const row = {
      label: normalizeReportLabel(transaction),
      amount: transaction.amount,
      createdAt: transaction.createdAt,
    }

    if (isCourseExpenseLabel(row.label)) {
      bucket.courseExcelExpense += transaction.amount
      bucket.courseRows.push(row)
    } else {
      bucket.regularExpense += transaction.amount
      bucket.regularRows.push(row)
    }

    buckets.set(key, bucket)
  }

  return Array.from(buckets.entries())
    .sort((left, right) => right[1].start - left[1].start)
    .map(([key, bucket]) => ({
      key,
      label: bucket.label,
      courseExcelExpense: bucket.courseExcelExpense,
      regularExpense: bucket.regularExpense,
      courseExcelRows: buildGroupedReportRows(bucket.courseRows),
      regularExpenseRows: buildGroupedReportRows(bucket.regularRows),
    }))
}

function buildCoursePerformance(transactions: Transaction[]): CoursePerformance {
  let totalExpenses = 0
  let totalIncome = 0

  for (const transaction of transactions) {
    if (transaction.type === 'expense' && isCourseExpenseLabel(normalizeReportLabel(transaction))) {
      totalExpenses += transaction.amount
    } else if (transaction.type === 'income' && isCourseIncomeTransaction(transaction)) {
      totalIncome += transaction.amount
    }
  }

  const remainingExpenses = totalExpenses - totalIncome
  const expensePercentage = totalExpenses === 0 ? 0 : (totalIncome / totalExpenses) * 100
  const largestMagnitude = Math.max(Math.abs(totalExpenses), Math.abs(totalIncome), Math.abs(remainingExpenses), 1)

  return {
    totalExpenses,
    totalIncome,
    remainingExpenses,
    expensePercentage,
    chartBars: [
      {
        label: 'Total expenses',
        value: totalExpenses,
        heightPercent: (Math.abs(totalExpenses) / largestMagnitude) * 100,
        tone: 'expense',
      },
      {
        label: 'Total income',
        value: totalIncome,
        heightPercent: (Math.abs(totalIncome) / largestMagnitude) * 100,
        tone: 'income',
      },
      {
        label: 'Remaining expenses',
        value: remainingExpenses,
        heightPercent: (Math.abs(remainingExpenses) / largestMagnitude) * 100,
        tone: remainingExpenses >= 0 ? 'expense' : 'income',
      },
    ],
  }
}

function buildCourseCoverageMonths(transactions: Transaction[]): CourseCoverageMonth[] {
  const buckets = new Map<
    string,
    {
      start: number
      label: string
      income: number
      expense: number
      entries: Map<string, ReportEntry>
      incomeRows: ReportDetailRow[]
      expenseRows: ReportDetailRow[]
    }
  >()

  for (const transaction of transactions) {
    if (transaction.type === 'transfer') {
      continue
    }

    if (transaction.type === 'income' && !isCourseIncomeTransaction(transaction)) {
      continue
    }

    const date = new Date(transaction.createdAt)
    const monthDate = monthStart(date)
    const key = monthDate.toISOString().slice(0, 7)
    const label = formatMonthTitle(monthDate)
    const bucket =
      buckets.get(key) ??
      {
        start: monthDate.getTime(),
        label,
        income: 0,
        expense: 0,
        entries: new Map<string, ReportEntry>(),
        incomeRows: [],
        expenseRows: [],
      }

    const amount = transaction.amount
    const rowLabel = normalizeReportLabel(transaction)
    const entryKey = `${transaction.type}:${rowLabel}`

    if (transaction.type === 'income') {
      bucket.income += amount
      bucket.incomeRows.push({ label: rowLabel, amount, createdAt: transaction.createdAt })
    } else {
      bucket.expense += amount
      bucket.expenseRows.push({ label: rowLabel, amount, createdAt: transaction.createdAt })
    }

    const existingEntry = bucket.entries.get(entryKey)
    if (existingEntry) {
      existingEntry.total += amount
    } else {
      bucket.entries.set(entryKey, { label: rowLabel, total: amount, type: transaction.type })
    }

    buckets.set(key, bucket)
  }

  return Array.from(buckets.entries())
    .sort((left, right) => right[1].start - left[1].start)
    .map(([key, bucket]) => ({
      key,
      label: bucket.label,
      income: bucket.income,
      expense: bucket.expense,
      net: bucket.income - bucket.expense,
      entries: Array.from(bucket.entries.values()).sort(
        (left, right) => right.total - left.total || left.label.localeCompare(right.label),
      ),
      incomeRows: [...bucket.incomeRows].sort(
        (left, right) => right.amount - left.amount || new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
      ),
      expenseRows: [...bucket.expenseRows].sort(
        (left, right) => right.amount - left.amount || new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
      ),
    }))
}

function buildCourseExpenseSplit(entries: ReportEntry[]) {
  let facebookAds = 0
  let fixedCost = 0

  for (const entry of entries) {
    if (entry.type !== 'expense') {
      continue
    }

    if (entry.label.trim().toLowerCase() === 'course excel facebook ads') {
      facebookAds += entry.total
    } else {
      fixedCost += entry.total
    }
  }

  return [
    { label: 'Facebook ads', total: facebookAds, expandable: false },
    { label: 'Fixed cost', total: fixedCost, expandable: true },
  ]
}

function normalizeName(value: string) {
  return value.trim().toLowerCase()
}

function matchesSearchFilter(transaction: Transaction, filter: SearchFilter, accountsById: Record<string, Account>) {
  const value = normalizeName(filter.value)
  if (filter.kind === 'note') {
    return transaction.note.trim().toLowerCase() === value
  }

  if (filter.kind === 'category') {
    return transaction.category.trim().toLowerCase() === value
  }

  const accountNames = [transaction.accountId, transaction.fromAccountId, transaction.toAccountId]
    .map((accountId) => (accountId ? accountsById[accountId]?.name.trim().toLowerCase() ?? '' : ''))
    .filter(Boolean)

  return accountNames.includes(value)
}

function findPreferredAccountId(accounts: Account[], preferredName: string) {
  return accounts.find((account) => normalizeName(account.name) === normalizeName(preferredName))?.id ?? ''
}

function findPreferredCategoryName(categories: Category[], preferredName: string) {
  return categories.find((category) => normalizeName(category.name) === normalizeName(preferredName))?.name ?? ''
}

function sortByPreferredNames<T>(items: T[], getName: (item: T) => string, preferredNames: string[]) {
  const preferredLookup = preferredNames.reduce<Record<string, number>>((map, name, index) => {
    map[normalizeName(name)] = index
    return map
  }, {})

  return [...items].sort((left, right) => {
    const leftRank = preferredLookup[normalizeName(getName(left))]
    const rightRank = preferredLookup[normalizeName(getName(right))]

    if (leftRank !== undefined || rightRank !== undefined) {
      if (leftRank === undefined) {
        return 1
      }
      if (rightRank === undefined) {
        return -1
      }
      return leftRank - rightRank
    }

    return getName(left).localeCompare(getName(right))
  })
}

function fromAccountRow(row: AccountRow): Account {
  return {
    id: row.id,
    name: row.name,
    openingBalance: Number(row.opening_balance),
  }
}

function fromCategoryRow(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
  }
}

function fromTransactionRow(row: TransactionRow): Transaction {
  return {
    id: row.id,
    type: row.type,
    amount: Number(row.amount),
    category: row.category,
    note: row.note ?? '',
    description: row.description ?? '',
    createdAt: row.created_at,
    accountId: row.account_id ?? undefined,
    fromAccountId: row.from_account_id ?? undefined,
    toAccountId: row.to_account_id ?? undefined,
  }
}

function toTransactionInsert(transaction: Transaction) {
  return {
    id: transaction.id,
    type: transaction.type,
    amount: transaction.amount,
    category: transaction.category,
    note: transaction.note,
    description: transaction.description,
    created_at: transaction.createdAt,
    account_id: transaction.accountId ?? null,
    from_account_id: transaction.fromAccountId ?? null,
    to_account_id: transaction.toAccountId ?? null,
  }
}

function buildDraftFromTransaction(transaction: Transaction): Draft {
  const note = shouldMirrorNoteToCategory(transaction.category) ? transaction.category : transaction.note
  return {
    id: transaction.id,
    mode: 'edit',
    type: transaction.type,
    createdAt: transaction.createdAt,
    date: formatDateInputValue(transaction.createdAt),
    accountId: transaction.type === 'transfer' ? '' : transaction.accountId ?? '',
    fromAccountId: transaction.type === 'transfer' ? transaction.fromAccountId ?? '' : '',
    toAccountId: transaction.type === 'transfer' ? transaction.toAccountId ?? '' : '',
    category: transaction.category,
    amount: transaction.amount.toString(),
    note,
    description: transaction.description,
  }
}

async function fetchRemoteData() {
  const [accountsResult, categoriesResult] = await Promise.all([
    supabase.from('accounts').select('id, name, opening_balance').order('name'),
    supabase.from('categories').select('id, name').order('name'),
  ])

  if (accountsResult.error) {
    throw accountsResult.error
  }
  if (categoriesResult.error) {
    throw categoriesResult.error
  }
  const accounts = (accountsResult.data as AccountRow[]).map(fromAccountRow)
  const categories = (categoriesResult.data as CategoryRow[]).map(fromCategoryRow)
  const transactions: Transaction[] = []
  const pageSize = 1000
  let from = 0

  while (true) {
    const { data: batch, error } = await supabase
      .from('transactions')
      .select('id, type, amount, category, note, description, created_at, account_id, from_account_id, to_account_id')
      .range(from, from + pageSize - 1)

    if (error) {
      throw error
    }

    const rows = (batch as TransactionRow[]) ?? []
    transactions.push(...rows.map(fromTransactionRow))

    if (rows.length < pageSize) {
      break
    }

    from += pageSize
  }

  return {
    accounts,
    categories,
    transactions,
  }
}

function App() {
  const [data, setData] = useState<StoredData>(emptyData)
  const [isLoading, setIsLoading] = useState(true)
  const [syncError, setSyncError] = useState('')
  const [activeView, setActiveView] = useState<View>('transactions')
  const [selectedMonth, setSelectedMonth] = useState(() => monthStart(new Date()))
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [composerOpen, setComposerOpen] = useState(false)
  const [accountEditorOpen, setAccountEditorOpen] = useState(false)
  const [accountDraft, setAccountDraft] = useState<AccountDraft>(emptyAccountDraft)
  const [categoryEditorOpen, setCategoryEditorOpen] = useState(false)
  const [categoryDraft, setCategoryDraft] = useState<CategoryDraft>(emptyCategoryDraft)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedSearchFilter, setSelectedSearchFilter] = useState<SearchFilter | null>(emptySearchFilter)
  const [noteSuggestionsOpen, setNoteSuggestionsOpen] = useState(false)
  const [reportMode, setReportMode] = useState<ReportMode>('all')
  const [reportSections, setReportSections] = useState<ReportSectionsState>({
    all: { summary: true, expenseSplit: true, coverage: false, details: true, performance: false },
    course: { summary: true, expenseSplit: true, details: true, performance: true },
  })
  const [openReportMonths, setOpenReportMonths] = useState<Record<ReportMode, Record<string, boolean>>>({
    all: {},
    course: {},
  })
  const [openExpenseSplitMonths, setOpenExpenseSplitMonths] = useState<Record<string, boolean>>({})
  const [openCoverageMonths, setOpenCoverageMonths] = useState<Record<string, boolean>>({})
  const [openCourseFixedCostMonths, setOpenCourseFixedCostMonths] = useState<Record<string, boolean>>({})
  const [accountTarget, setAccountTarget] = useState<AccountTarget>('account')
  const [composerPanel, setComposerPanel] = useState<ComposerPanel>(null)
  const [transactionSelectMode, setTransactionSelectMode] = useState(false)
  const [selectedTransactionIds, setSelectedTransactionIds] = useState<string[]>([])
  const overlayDepth = useRef(0)

  useEffect(() => {
    const loadData = async () => {
      if (!isSupabaseConfigured) {
        setData(emptyData)
        setSyncError('Supabase is not configured.')
        setIsLoading(false)
        return
      }

      try {
        const remoteData = await fetchRemoteData()
        setData(remoteData)
        setSyncError('')
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to load data from Supabase.'
        setData(emptyData)
        setSyncError(message)
      } finally {
        setIsLoading(false)
      }
    }

    void loadData()
  }, [])

  useEffect(() => {
    const onPopState = () => {
      if (composerOpen) {
        setComposerOpen(false)
        setDraft(emptyDraft)
        setComposerPanel(null)
        setNoteSuggestionsOpen(false)
        overlayDepth.current = Math.max(0, overlayDepth.current - 1)
        return
      }

      if (searchOpen) {
        setSearchOpen(false)
        setSearchQuery('')
        setSelectedSearchFilter(null)
        overlayDepth.current = Math.max(0, overlayDepth.current - 1)
        return
      }

      if (categoryEditorOpen) {
        setCategoryEditorOpen(false)
        setCategoryDraft(emptyCategoryDraft)
        overlayDepth.current = Math.max(0, overlayDepth.current - 1)
        return
      }

      if (accountEditorOpen) {
        setAccountEditorOpen(false)
        setAccountDraft(emptyAccountDraft)
        overlayDepth.current = Math.max(0, overlayDepth.current - 1)
        return
      }

    }

    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [accountEditorOpen, categoryEditorOpen, composerOpen, searchOpen])

  const pushOverlayHistory = () => {
    window.history.pushState({ overlay: true, depth: overlayDepth.current + 1 }, '')
    overlayDepth.current += 1
  }

  const closeComposer = () => {
    if (composerOpen) {
      window.history.back()
    }
  }

  const closeAccountEditor = () => {
    if (accountEditorOpen) {
      window.history.back()
    }
  }

  const closeCategoryEditor = () => {
    if (categoryEditorOpen) {
      window.history.back()
    }
  }

  const closeSearch = () => {
    if (searchOpen) {
      window.history.back()
    }
  }

  const setView = (view: View) => {
    setActiveView(view)
    if (view !== 'transactions') {
      clearTransactionSelection()
    }
  }

  const openComposer = (type: TransactionType = 'expense') => {
    setTransactionSelectMode(false)
    setSelectedTransactionIds([])
    setDraft(buildDraftForType(type))
    setAccountTarget(type === 'transfer' ? 'from' : 'account')
    setComposerPanel(null)
    setNoteSuggestionsOpen(false)
    setComposerOpen(true)
    pushOverlayHistory()
  }

  const openAccountEditor = (account?: Account) => {
    if (account) {
      setAccountDraft({
        id: account.id,
        name: account.name,
        openingBalance: account.openingBalance.toString(),
        mode: 'edit',
      })
    } else {
      setAccountDraft(emptyAccountDraft)
    }

    setAccountEditorOpen(true)
    pushOverlayHistory()
  }

  const openCategoryEditor = (category?: Category) => {
    if (category) {
      setCategoryDraft({
        id: category.id,
        name: category.name,
        mode: 'edit',
      })
    } else {
      setCategoryDraft(emptyCategoryDraft)
    }

    setCategoryEditorOpen(true)
    pushOverlayHistory()
  }

  const openSearch = () => {
    setSearchOpen(true)
    setSearchQuery('')
    setSelectedSearchFilter(null)
    pushOverlayHistory()
  }

  const openTransactionEditor = (transaction: Transaction) => {
    setTransactionSelectMode(false)
    setSelectedTransactionIds([])
    setDraft(buildDraftFromTransaction(transaction))
    setAccountTarget(transaction.type === 'transfer' ? 'from' : 'account')
    setComposerPanel(null)
    setNoteSuggestionsOpen(false)
    setComposerOpen(true)
    setView('transactions')
    pushOverlayHistory()
  }

  const closeNoteSuggestions = () => {
    window.setTimeout(() => setNoteSuggestionsOpen(false), 120)
  }

  const toggleTransactionSelectMode = () => {
    setTransactionSelectMode((current) => {
      const next = !current
      if (!next) {
        setSelectedTransactionIds([])
      }
      return next
    })
  }

  const toggleSelectedTransaction = (transactionId: string) => {
    setSelectedTransactionIds((current) =>
      current.includes(transactionId) ? current.filter((id) => id !== transactionId) : [...current, transactionId],
    )
  }

  const clearTransactionSelection = () => {
    setTransactionSelectMode(false)
    setSelectedTransactionIds([])
  }

  const deleteTransactionByIds = async (transactionIds: string[]) => {
    const uniqueIds = [...new Set(transactionIds)]
    if (uniqueIds.length === 0) {
      return
    }

    const confirmation =
      uniqueIds.length === 1
        ? window.confirm('Delete this transaction? This cannot be undone.')
        : window.confirm(`Delete ${uniqueIds.length} transactions? This cannot be undone.`)

    if (!confirmation) {
      return
    }

    try {
      const { error } = await supabase.from('transactions').delete().in('id', uniqueIds)

      if (error) {
        throw error
      }

      setData((current) => ({
        ...current,
        transactions: current.transactions.filter((transaction) => !uniqueIds.includes(transaction.id)),
      }))
      setSyncError('')

      if (draft.id && uniqueIds.includes(draft.id)) {
        closeComposer()
      }

      const remainingSelectedCount = selectedTransactionIds.filter((id) => !uniqueIds.includes(id)).length
      setSelectedTransactionIds((current) => current.filter((id) => !uniqueIds.includes(id)))
      if (remainingSelectedCount === 0) {
        setTransactionSelectMode(false)
      }
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Unable to delete transaction.')
    }
  }

  const deleteCurrentTransaction = async () => {
    if (!draft.id) {
      return
    }

    await deleteTransactionByIds([draft.id])
  }

  const accountsById = useMemo(
    () =>
      data.accounts.reduce<Record<string, Account>>((map, account) => {
        map[account.id] = account
        return map
      }, {}),
    [data.accounts],
  )

  const accountBalances = useMemo(() => {
    const balances = data.accounts.reduce<Record<string, number>>((map, account) => {
      map[account.id] = account.openingBalance
      return map
    }, {})

    for (const tx of data.transactions) {
      if (tx.type === 'income' && tx.accountId) {
        balances[tx.accountId] = (balances[tx.accountId] ?? 0) + tx.amount
      } else if (tx.type === 'expense' && tx.accountId) {
        balances[tx.accountId] = (balances[tx.accountId] ?? 0) - tx.amount
      } else if (tx.type === 'transfer' && tx.fromAccountId && tx.toAccountId) {
        balances[tx.fromAccountId] = (balances[tx.fromAccountId] ?? 0) - tx.amount
        balances[tx.toAccountId] = (balances[tx.toAccountId] ?? 0) + tx.amount
      }
    }

    return balances
  }, [data.accounts, data.transactions])

  const transactionBalances = useMemo(() => {
    const balances = data.accounts.reduce<Record<string, number>>((map, account) => {
      map[account.id] = account.openingBalance
      return map
    }, {})

    const chronologicalTransactions = [...data.transactions].sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime()
      const timeB = new Date(b.createdAt).getTime()
      if (timeA !== timeB) {
        return timeA - timeB
      }
      return a.id.localeCompare(b.id)
    })

    const txBalances: Record<string, number> = {}

    for (const tx of chronologicalTransactions) {
      if (tx.type === 'income' && tx.accountId) {
        balances[tx.accountId] = (balances[tx.accountId] ?? 0) + tx.amount
        txBalances[tx.id] = balances[tx.accountId]
      } else if (tx.type === 'expense' && tx.accountId) {
        balances[tx.accountId] = (balances[tx.accountId] ?? 0) - tx.amount
        txBalances[tx.id] = balances[tx.accountId]
      } else if (tx.type === 'transfer' && tx.fromAccountId && tx.toAccountId) {
        balances[tx.fromAccountId] = (balances[tx.fromAccountId] ?? 0) - tx.amount
        balances[tx.toAccountId] = (balances[tx.toAccountId] ?? 0) + tx.amount
        txBalances[tx.id] = balances[tx.fromAccountId]
      }
    }

    return txBalances
  }, [data.accounts, data.transactions])

  const accountMetrics = useMemo(() => {
    const preferredOrderLookup = preferredAccountOrder.reduce<Record<string, number>>((map, name, index) => {
      map[name] = index
      return map
    }, {})

    const latestActivityByAccount = data.transactions.reduce<Record<string, number>>((map, transaction) => {
      const timestamp = new Date(transaction.createdAt).getTime()
      const accountIds =
        transaction.type === 'transfer'
          ? [transaction.fromAccountId, transaction.toAccountId]
          : [transaction.accountId]

      for (const accountId of accountIds) {
        if (!accountId) {
          continue
        }

        map[accountId] = Math.max(map[accountId] ?? 0, timestamp)
      }

      return map
    }, {})

    const rows = data.accounts.map((account) => ({
      ...account,
      balance: accountBalances[account.id] ?? account.openingBalance,
      latestActivity: latestActivityByAccount[account.id] ?? 0,
    }))

    rows.sort((left, right) => {
      const leftPreferred = preferredOrderLookup[left.name]
      const rightPreferred = preferredOrderLookup[right.name]

      if (leftPreferred !== undefined || rightPreferred !== undefined) {
        if (leftPreferred === undefined) {
          return 1
        }
        if (rightPreferred === undefined) {
          return -1
        }
        return leftPreferred - rightPreferred
      }

      if (left.latestActivity !== right.latestActivity) {
        return right.latestActivity - left.latestActivity
      }

      return left.name.localeCompare(right.name)
    })

    const assets = rows.reduce((sum, account) => sum + Math.max(account.balance, 0), 0)
    const liabilities = rows.reduce((sum, account) => sum + Math.abs(Math.min(account.balance, 0)), 0)

    return {
      rows,
      assets,
      liabilities,
      total: assets - liabilities,
    }
  }, [accountBalances, data.accounts, data.transactions])

  const sortedTransactions = useMemo(
    () => [...data.transactions].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [data.transactions],
  )

  const monthTransactions = useMemo(
    () => sortedTransactions.filter((transaction) => isSameMonth(new Date(transaction.createdAt), selectedMonth)),
    [selectedMonth, sortedTransactions],
  )

  const noteSuggestions = useMemo(
    () =>
      Array.from(
        new Set(
          data.transactions
            .map((transaction) => transaction.note.trim())
            .filter((note) => note.length > 0),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [data.transactions],
  )

  const filteredNoteSuggestions = useMemo(() => {
    const query = draft.note.trim().toLowerCase()
    const items = query ? noteSuggestions.filter((note) => note.toLowerCase().includes(query)) : noteSuggestions
    return items.slice(0, 10)
  }, [draft.note, noteSuggestions])

  const searchSuggestions = useMemo(() => {
    const accountsById = data.accounts.reduce<Record<string, Account>>((map, account) => {
      map[account.id] = account
      return map
    }, {})
    const counts = new Map<string, { kind: SearchFilterKind; value: string; count: number }>()
    const add = (kind: SearchFilterKind, rawValue: string) => {
      const value = rawValue.trim()
      if (!value) {
        return
      }

      const key = `${kind}:${normalizeName(value)}`
      const current = counts.get(key)
      if (current) {
        current.count += 1
      } else {
        counts.set(key, { kind, value, count: 1 })
      }
    }

    for (const transaction of data.transactions) {
      add('note', transaction.note)
      add('category', transaction.category)

      const accountIds = new Set([transaction.accountId, transaction.fromAccountId, transaction.toAccountId].filter(Boolean) as string[])
      for (const accountId of accountIds) {
        add('account', accountsById[accountId]?.name ?? '')
      }
    }

    const query = searchQuery.trim().toLowerCase()
    return Array.from(counts.values())
      .filter((item) => !query || item.value.toLowerCase().includes(query))
      .sort((left, right) => right.count - left.count || left.kind.localeCompare(right.kind) || left.value.localeCompare(right.value))
  }, [data.accounts, data.transactions, searchQuery])

  const monthlySummary = useMemo(() => {
    return monthTransactions.reduce(
      (summary, transaction) => {
        if (transaction.type === 'income') {
          summary.income += transaction.amount
        } else if (transaction.type === 'expense') {
          summary.expense += transaction.amount
        } else {
          summary.transfer += transaction.amount
        }
        return summary
      },
      { income: 0, expense: 0, transfer: 0 },
    )
  }, [monthTransactions])

  const groupedTransactions = useMemo(() => {
    return monthTransactions.reduce<
      Array<{
        key: string
        summary: ReturnType<typeof formatDaySummary>
        income: number
        expense: number
        items: Transaction[]
      }>
    >((groups, transaction) => {
      const date = new Date(transaction.createdAt)
      const key = date.toISOString().slice(0, 10)
      const existing = groups.find((group) => group.key === key)

      if (!existing) {
        groups.push({
          key,
          summary: formatDaySummary(transaction.createdAt),
          income: transaction.type === 'income' ? transaction.amount : 0,
          expense: transaction.type === 'expense' ? transaction.amount : 0,
          items: [transaction],
        })
        return groups
      }

      existing.items.push(transaction)
      if (transaction.type === 'income') {
        existing.income += transaction.amount
      } else if (transaction.type === 'expense') {
        existing.expense += transaction.amount
      }

      return groups
    }, [])
  }, [monthTransactions])

  const selectedSearchTransactions = useMemo(() => {
    if (!selectedSearchFilter) {
      return []
    }

    const accountsById = data.accounts.reduce<Record<string, Account>>((map, account) => {
      map[account.id] = account
      return map
    }, {})

    return [...data.transactions]
      .filter((transaction) => matchesSearchFilter(transaction, selectedSearchFilter, accountsById))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  }, [data.accounts, data.transactions, selectedSearchFilter])

  const selectedSearchSummary = useMemo(() => {
    return selectedSearchTransactions.reduce(
      (summary, transaction) => {
        if (transaction.type === 'income') {
          summary.income += transaction.amount
        } else if (transaction.type === 'expense') {
          summary.expense += transaction.amount
        } else {
          summary.transfer += transaction.amount
        }
        return summary
      },
      { income: 0, expense: 0, transfer: 0 },
    )
  }, [selectedSearchTransactions])

  const reportMonths = useMemo(() => buildMonthlyReportGroups(data.transactions, 'all'), [data.transactions])
  const courseReportMonths = useMemo(() => buildMonthlyReportGroups(data.transactions, 'course'), [data.transactions])
  const expenseSplitMonths = useMemo(() => buildExpenseSplitMonths(data.transactions), [data.transactions])
  const coursePerformance = useMemo(() => buildCoursePerformance(data.transactions), [data.transactions])
  const courseCoverageMonths = useMemo(() => buildCourseCoverageMonths(data.transactions), [data.transactions])
  const activeReportMonths = reportMode === 'all' ? reportMonths : courseReportMonths
  const activeReportSectionState = reportSections[reportMode]
  const activeOpenReportMonths = openReportMonths[reportMode]
  const activeOpenCoverageMonths = openCoverageMonths

  const orderedComposerAccounts = useMemo(
    () => sortByPreferredNames(data.accounts, (account) => account.name, composerPreferredAccountOrder),
    [data.accounts],
  )

  const orderedComposerCategories = useMemo(
    () => sortByPreferredNames(data.categories, (category) => category.name, composerPreferredCategoryOrder),
    [data.categories],
  )

  const defaultExpenseCategory = useMemo(
    () => findPreferredCategoryName(data.categories, 'Variable Expenses') || orderedComposerCategories[0]?.name || '',
    [data.categories, orderedComposerCategories],
  )

  const defaultIncomeCategory = useMemo(
    () => findPreferredCategoryName(data.categories, 'sold excel course') || orderedComposerCategories[0]?.name || '',
    [data.categories, orderedComposerCategories],
  )

  const defaultAccountId = useMemo(
    () => findPreferredAccountId(data.accounts, 'ICICI Bank') || orderedComposerAccounts[0]?.id || '',
    [data.accounts, orderedComposerAccounts],
  )

  const buildDraftForType = (
    type: TransactionType,
    createdAt = new Date().toISOString(),
    dateValue = formatDateInputValue(createdAt),
  ): Draft => ({
    ...emptyDraft,
    type,
    createdAt,
    date: dateValue,
    accountId: type === 'transfer' ? '' : defaultAccountId,
    fromAccountId: type === 'transfer' ? defaultAccountId : '',
    toAccountId: '',
    category: type === 'expense' ? defaultExpenseCategory : type === 'income' ? defaultIncomeCategory : 'Transfer',
    note: type === 'income' ? defaultIncomeCategory : type === 'transfer' ? 'Transfer' : '',
  })

  const toggleReportSection = (
    mode: ReportMode,
    section: 'summary' | 'expenseSplit' | 'coverage' | 'details' | 'performance',
  ) => {
    setReportSections((current) =>
      mode === 'all'
        ? {
            ...current,
            all: {
              ...current.all,
              [section]: !current.all[section as keyof ReportSectionAll],
            },
          }
        : {
            ...current,
            course: {
              ...current.course,
              [section]: !current.course[section as keyof ReportSectionBase],
            },
          },
    )
  }

  const toggleReportMonth = (mode: ReportMode, key: string) => {
    setOpenReportMonths((current) => ({
      ...current,
      [mode]: {
        ...current[mode],
        [key]: !current[mode][key],
      },
    }))
  }

  const updateDraft = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((current): Draft => {
      if (key === 'category' && shouldMirrorNoteToCategory(String(value))) {
        const mirrored = String(value)
        return { ...current, category: mirrored, note: mirrored }
      }

      return { ...current, [key]: value } as Draft
    })
  }

  const updateAccountDraft = <K extends keyof AccountDraft>(key: K, value: AccountDraft[K]) => {
    setAccountDraft((current) => ({ ...current, [key]: value }))
  }

  const updateCategoryDraft = <K extends keyof CategoryDraft>(key: K, value: CategoryDraft[K]) => {
    setCategoryDraft((current) => ({ ...current, [key]: value }))
  }

  const applyAccountSelection = (accountId: string) => {
    if (draft.type === 'transfer') {
      if (accountTarget === 'from') {
        setDraft((current) => ({
          ...current,
          fromAccountId: accountId,
          toAccountId: current.toAccountId === accountId ? '' : current.toAccountId,
        }))
        setAccountTarget('to')
      } else {
        setDraft((current) => ({
          ...current,
          toAccountId: accountId,
          fromAccountId: current.fromAccountId === accountId ? '' : current.fromAccountId,
        }))
      }
      return
    }

    updateDraft('accountId', accountId)
  }

  const saveTransaction = async () => {
    const isEditing = draft.mode === 'edit' && Boolean(draft.id)
    const amount = parseMoneyInput(draft.amount)
    if (!amount || amount <= 0) {
      return
    }

    if (draft.type === 'transfer') {
      if (!draft.fromAccountId || !draft.toAccountId || draft.fromAccountId === draft.toAccountId) {
        return
      }
    } else if (!draft.accountId) {
      return
    }

    const transactionId = isEditing && draft.id ? draft.id : crypto.randomUUID()
      const transaction: Transaction = {
        id: transactionId,
        type: draft.type,
        amount,
        category: draft.category.trim() || (draft.type === 'transfer' ? 'Transfer' : 'Uncategorized'),
        note: shouldMirrorNoteToCategory(draft.category) ? draft.category.trim() : draft.note.trim(),
        description: draft.description.trim(),
        createdAt: combineDateWithSourceTime(draft.date || formatDateInputValue(draft.createdAt), draft.createdAt),
        accountId: draft.type === 'transfer' ? undefined : draft.accountId,
        fromAccountId: draft.type === 'transfer' ? draft.fromAccountId : undefined,
        toAccountId: draft.type === 'transfer' ? draft.toAccountId : undefined,
      }

    try {
      const payload = toTransactionInsert(transaction)

      if (isEditing) {
        const { data: updatedRow, error } = await supabase
          .from('transactions')
          .update(payload)
          .eq('id', transactionId)
          .select('id, type, amount, category, note, description, created_at, account_id, from_account_id, to_account_id')
          .single()

        if (error) {
          throw error
        }

        setData((current) => ({
          ...current,
          transactions: current.transactions.map((item) => (item.id === transactionId ? fromTransactionRow(updatedRow as TransactionRow) : item)),
        }))
      } else {
        const { data: insertedRow, error } = await supabase
          .from('transactions')
          .insert(payload)
          .select('id, type, amount, category, note, description, created_at, account_id, from_account_id, to_account_id')
          .single()

        if (error) {
          throw error
        }

        setData((current) => ({
          ...current,
          transactions: [fromTransactionRow(insertedRow as TransactionRow), ...current.transactions],
        }))
      }

      setSyncError('')
      if (isEditing) {
        closeComposer()
        setActiveView('transactions')
      } else {
        setComposerPanel(null)
        setDraft((current) => {
          const nextDraft = buildDraftForType(current.type)

          if (current.type === 'transfer') {
            nextDraft.fromAccountId = current.fromAccountId || nextDraft.fromAccountId
            nextDraft.toAccountId = current.toAccountId || nextDraft.toAccountId
            nextDraft.category = current.category || nextDraft.category
          } else {
            nextDraft.accountId = current.accountId || nextDraft.accountId
            nextDraft.category = current.category || nextDraft.category
            if (shouldMirrorNoteToCategory(nextDraft.category)) {
              nextDraft.note = nextDraft.category
            }
          }

          return nextDraft
        })
      }
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Unable to save transaction.')
    }
  }

  const saveAccount = async () => {
    const name = accountDraft.name.trim()
    if (!name) {
      return
    }

    const openingBalance = Number.isNaN(parseMoneyInput(accountDraft.openingBalance))
      ? 0
      : parseMoneyInput(accountDraft.openingBalance)

    try {
      if (accountDraft.mode === 'edit' && accountDraft.id) {
        const { data: updatedRow, error } = await supabase
          .from('accounts')
          .update({
            name,
            opening_balance: openingBalance,
          })
          .eq('id', accountDraft.id)
          .select('id, name, opening_balance')
          .single()

        if (error) {
          throw error
        }

        const updatedAccount = fromAccountRow(updatedRow as AccountRow)
        setData((current) => ({
          ...current,
          accounts: current.accounts.map((account) => (account.id === updatedAccount.id ? updatedAccount : account)),
        }))
      } else {
        const { data: insertedRow, error } = await supabase
          .from('accounts')
          .insert({
            id: crypto.randomUUID(),
            name,
            opening_balance: openingBalance,
          })
          .select('id, name, opening_balance')
          .single()

        if (error) {
          throw error
        }

        const insertedAccount = fromAccountRow(insertedRow as AccountRow)
        setData((current) => ({
          ...current,
          accounts: [...current.accounts, insertedAccount],
        }))
      }

      setSyncError('')
      closeAccountEditor()
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Unable to save account.')
    }
  }

  const deleteAccount = async () => {
    if (!accountDraft.id) {
      return
    }

    try {
      const { error: transactionError } = await supabase
        .from('transactions')
        .delete()
        .or(`account_id.eq.${accountDraft.id},from_account_id.eq.${accountDraft.id},to_account_id.eq.${accountDraft.id}`)

      if (transactionError) {
        throw transactionError
      }

      const { error: accountError } = await supabase.from('accounts').delete().eq('id', accountDraft.id)
      if (accountError) {
        throw accountError
      }

      setData((current) => ({
        ...current,
        accounts: current.accounts.filter((account) => account.id !== accountDraft.id),
        transactions: current.transactions.filter(
          (transaction) =>
            transaction.accountId !== accountDraft.id &&
            transaction.fromAccountId !== accountDraft.id &&
            transaction.toAccountId !== accountDraft.id,
        ),
      }))
      setSyncError('')
      closeAccountEditor()
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Unable to delete account.')
    }
  }

  const saveCategory = async () => {
    const name = categoryDraft.name.trim()
    if (!name) {
      return
    }

    if (data.categories.some((category) => category.name.toLowerCase() === name.toLowerCase() && category.id !== categoryDraft.id)) {
      return
    }

    try {
      if (categoryDraft.mode === 'edit' && categoryDraft.id) {
        const previousName = data.categories.find((category) => category.id === categoryDraft.id)?.name ?? ''

        if (previousName && previousName !== name) {
          const { error: transactionError } = await supabase
            .from('transactions')
            .update({ category: name })
            .eq('category', previousName)

          if (transactionError) {
            throw transactionError
          }
        }

        const { data: updatedRow, error } = await supabase
          .from('categories')
          .update({ name })
          .eq('id', categoryDraft.id)
          .select('id, name')
          .single()

        if (error) {
          throw error
        }

        const updatedCategory = fromCategoryRow(updatedRow as CategoryRow)
        setData((current) => ({
          ...current,
          categories: current.categories.map((category) => (category.id === updatedCategory.id ? updatedCategory : category)),
          transactions: current.transactions.map((transaction) =>
            transaction.category === previousName ? { ...transaction, category: name } : transaction,
          ),
        }))
      } else {
        const { data: insertedRow, error } = await supabase
          .from('categories')
          .insert({
            id: crypto.randomUUID(),
            name,
          })
          .select('id, name')
          .single()

        if (error) {
          throw error
        }

        const insertedCategory = fromCategoryRow(insertedRow as CategoryRow)
        setData((current) => ({
          ...current,
          categories: [...current.categories, insertedCategory],
        }))
      }

      setSyncError('')
      setCategoryDraft(emptyCategoryDraft)
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Unable to save category.')
    }
  }

  const deleteCategory = async (category: Category) => {
    try {
      const { error: transactionError } = await supabase
        .from('transactions')
        .update({ category: 'Uncategorized' })
        .eq('category', category.name)

      if (transactionError) {
        throw transactionError
      }

      const { error: categoryError } = await supabase.from('categories').delete().eq('id', category.id)
      if (categoryError) {
        throw categoryError
      }

      setData((current) => ({
        ...current,
        categories: current.categories.filter((item) => item.id !== category.id),
        transactions: current.transactions.map((transaction) =>
          transaction.category === category.name ? { ...transaction, category: 'Uncategorized' } : transaction,
        ),
      }))

      if (draft.category === category.name) {
        updateDraft('category', '')
      }

      if (categoryDraft.id === category.id) {
        setCategoryDraft(emptyCategoryDraft)
      }

      setSyncError('')
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : 'Unable to delete category.')
    }
  }

  const composerSelectedAccountId =
    draft.type === 'transfer' ? (accountTarget === 'to' ? draft.toAccountId : draft.fromAccountId) : draft.accountId
  const composerSelectedAccount = composerSelectedAccountId ? accountsById[composerSelectedAccountId] : undefined
  const composerSelectedBalance = composerSelectedAccount
    ? accountBalances[composerSelectedAccount.id] ?? composerSelectedAccount.openingBalance
    : null
  const composerBalanceLabel =
    draft.type === 'transfer' ? `${accountTarget === 'from' ? 'From' : 'To'} account balance` : 'Selected account balance'

  const screenTitle =
    activeView === 'transactions'
      ? formatMonthTitle(selectedMonth)
      : activeView === 'accounts'
        ? 'Accounts'
        : 'Reports'

  return (
    <div className="app-shell">
      <div className="phone-frame">
        <header className="topbar">
          {activeView === 'transactions' ? (
            <div className="month-header">
              <button type="button" className="icon-button" onClick={() => setSelectedMonth((current) => addMonths(current, -1))}>
                ‹
              </button>
              <div className="title-stack month-title">
                <h1>{screenTitle}</h1>
              </div>
              <button type="button" className="icon-button" onClick={() => setSelectedMonth((current) => addMonths(current, 1))}>
                ›
              </button>
            </div>
          ) : (
            <div className="title-stack">
              <h1>{screenTitle}</h1>
            </div>
          )}

          {activeView === 'transactions' ? (
            <div className="topbar-actions">
              <button type="button" className="inline-action topbar-action" onClick={toggleTransactionSelectMode}>
                {transactionSelectMode ? 'Cancel select' : 'Select'}
              </button>
              <button type="button" className="icon-button" onClick={openSearch} aria-label="Search notes">
                ⌕
              </button>
            </div>
          ) : activeView === 'accounts' ? (
            <button type="button" className="icon-button" onClick={() => openAccountEditor()} aria-label="Add account">
              +
            </button>
          ) : (
            <div className="header-spacer" />
          )}
        </header>

        <main className="app-content">
          {(isLoading || syncError) && (
            <section className={syncError ? 'sync-banner sync-banner-error' : 'sync-banner'}>
              {isLoading ? 'Loading Supabase data...' : syncError}
            </section>
          )}

          {activeView === 'transactions' && (
            <section className="transactions-screen">
              <div className="summary-band">
                <div>
                  <span>Income</span>
                  <strong className="income-text">{formatCurrency(monthlySummary.income)}</strong>
                </div>
                <div>
                  <span>Expenses</span>
                  <strong className="expense-text">{formatCurrency(monthlySummary.expense)}</strong>
                </div>
                <div>
                  <span>Transfer</span>
                  <strong>{formatCurrency(monthlySummary.transfer)}</strong>
                </div>
              </div>

              {transactionSelectMode && (
                <div className="selection-bar">
                  <span>{selectedTransactionIds.length} selected</span>
                  <div className="selection-actions">
                    <button
                      type="button"
                      className="inline-action"
                      onClick={() =>
                        setSelectedTransactionIds(monthTransactions.map((transaction) => transaction.id))
                      }
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      className="delete-button selection-delete"
                      onClick={() => void deleteTransactionByIds(selectedTransactionIds)}
                      disabled={selectedTransactionIds.length === 0}
                    >
                      Delete selected
                    </button>
                    <button type="button" className="ghost-button" onClick={clearTransactionSelection}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="transaction-feed">
                {groupedTransactions.length === 0 ? (
                  <div className="empty-state">No transactions for this month.</div>
                ) : (
                  groupedTransactions.map((group) => (
                    <section className="day-section" key={group.key}>
                      <header className="day-banner">
                        <div className="day-stamp">
                          <strong>{group.summary.day}</strong>
                          <span>{group.summary.weekday}</span>
                          <small>{group.summary.monthYear}</small>
                        </div>
                        <div className="day-metrics">
                          <span className="income-text">{formatCurrency(group.income)}</span>
                          <span className="expense-text">{formatCurrency(group.expense)}</span>
                        </div>
                      </header>

                      <div className="day-items">
                        {group.items.map((transaction) => {
                          const targetAccountId = transaction.type === 'transfer' ? transaction.fromAccountId : transaction.accountId
                          const targetAccountName = targetAccountId ? (accountsById[targetAccountId]?.name ?? 'Unknown') : 'Unknown'
                          const balanceAtPoint = targetAccountId ? (transactionBalances[transaction.id] ?? 0) : 0

                          return (
                            <article
                              className={
                                transactionSelectMode && selectedTransactionIds.includes(transaction.id)
                                  ? 'compact-transaction transaction-row transaction-row-selected'
                                  : 'compact-transaction transaction-row'
                              }
                              key={transaction.id}
                              onClick={() =>
                                transactionSelectMode ? toggleSelectedTransaction(transaction.id) : openTransactionEditor(transaction)
                              }
                              role="button"
                              tabIndex={0}
                              aria-pressed={transactionSelectMode ? selectedTransactionIds.includes(transaction.id) : undefined}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter' || event.key === ' ') {
                                  event.preventDefault()
                                  if (transactionSelectMode) {
                                    toggleSelectedTransaction(transaction.id)
                                  } else {
                                    openTransactionEditor(transaction)
                                  }
                                }
                              }}
                            >
                              {transactionSelectMode && (
                                <span
                                  className={
                                    selectedTransactionIds.includes(transaction.id)
                                      ? 'transaction-select-dot selected'
                                      : 'transaction-select-dot'
                                  }
                                  aria-hidden="true"
                                />
                              )}
                              <div className="compact-note-col">
                                <h3>{transaction.note || transaction.description || transaction.category || 'Uncategorized'}</h3>
                              </div>
                              <div className="compact-account-col">
                                <span className="account-name">{targetAccountName}</span>
                                <span className="account-balance">Bal: {formatCurrency(balanceAtPoint)}</span>
                              </div>
                              <div className="compact-amount-col">
                                <strong className={transaction.type === 'expense' ? 'expense-text' : 'income-text'}>
                                  {transaction.type === 'expense' ? '-' : '+'}
                                  {formatCurrency(transaction.amount)}
                                </strong>
                              </div>
                            </article>
                          )
                        })}
                      </div>
                    </section>
                  ))
                )}
              </div>

              <button type="button" className="fab primary-fab" onClick={() => openComposer('expense')}>
                +
              </button>
            </section>
          )}

          {activeView === 'accounts' && (
            <section className="accounts-screen">
              <div className="summary-band accounts-summary-band">
                <div>
                  <span>Assets</span>
                  <strong className="income-text">{formatCurrency(accountMetrics.assets)}</strong>
                </div>
                <div>
                  <span>Liabilities</span>
                  <strong className="expense-text">{formatCurrency(accountMetrics.liabilities)}</strong>
                </div>
                <div>
                  <span>Total</span>
                  <strong>{formatCurrency(accountMetrics.total)}</strong>
                </div>
              </div>

              <div className="account-total-row">
                <span>Accounts</span>
                <strong>{formatCurrency(accountMetrics.total)}</strong>
              </div>

              <div className="accounts-list">
                {accountMetrics.rows.map((account) => (
                  <button type="button" className="account-list-row" key={account.id} onClick={() => openAccountEditor(account)}>
                    <span>{account.name}</span>
                    <strong>{formatCurrency(account.balance)}</strong>
                  </button>
                ))}
              </div>

              <button type="button" className="accounts-inline-add" onClick={() => openAccountEditor()}>
                Add account
              </button>
            </section>
          )}

          {activeView === 'reports' && (
            <section className="reports-screen">
              <div className="reports-tabs">
                <button
                  type="button"
                  className={reportMode === 'all' ? 'reports-tab active' : 'reports-tab'}
                  onClick={() => setReportMode('all')}
                >
                  Full view
                </button>
                <button
                  type="button"
                  className={reportMode === 'course' ? 'reports-tab active' : 'reports-tab'}
                  onClick={() => setReportMode('course')}
                >
                  Course only
                </button>
              </div>

              {reportMode === 'course' && (
                <section className="report-card">
                  <button
                    type="button"
                    className="report-section-head"
                    onClick={() => toggleReportSection('course', 'performance')}
                  >
                    <div>
                      <span className="report-eyebrow">Course excel</span>
                      <h2>Performance snapshot</h2>
                    </div>
                    <span>{activeReportSectionState.performance ? 'Hide' : 'Show'}</span>
                  </button>

                  {activeReportSectionState.performance && (
                    <>
                      <div className="report-metric-grid">
                        <div className="report-metric">
                          <span>Total expenses</span>
                          <strong className="expense-text">{formatCurrency(coursePerformance.totalExpenses)}</strong>
                        </div>
                        <div className="report-metric">
                          <span>Total income</span>
                          <strong className="income-text">{formatCurrency(coursePerformance.totalIncome)}</strong>
                        </div>
                        <div className="report-metric">
                          <span>Remaining expenses</span>
                          <strong className={coursePerformance.remainingExpenses >= 0 ? 'expense-text' : 'income-text'}>
                            {formatCurrency(coursePerformance.remainingExpenses)}
                          </strong>
                        </div>
                        <div className="report-metric">
                          <span>Expense % of income</span>
                          <strong>{formatPercentage(coursePerformance.expensePercentage)}</strong>
                        </div>
                      </div>

                      <div className="course-chart">
                        {coursePerformance.chartBars.map((bar) => (
                          <div className="course-chart-item" key={bar.label}>
                            <div className="course-chart-bar-wrap">
                              <div
                                className={bar.tone === 'income' ? 'course-chart-bar income-bar' : 'course-chart-bar expense-bar'}
                                style={{ height: `${bar.heightPercent}%` }}
                              />
                            </div>
                            <strong className={bar.tone === 'income' ? 'income-text' : 'expense-text'}>
                              {formatCurrency(bar.value)}
                            </strong>
                            <span>{bar.label}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </section>
              )}

              {reportMode === 'all' && (
                <section className="report-card">
                  <button
                    type="button"
                    className="report-section-head"
                    onClick={() => toggleReportSection('all', 'coverage')}
                  >
                    <div>
                      <span className="report-eyebrow">Course income</span>
                      <h2>Income vs expenses</h2>
                    </div>
                    <span>{reportSections.all.coverage ? 'Hide' : 'Show'}</span>
                  </button>

                  {reportSections.all.coverage && (
                    <div className="report-table-wrap report-table-wrap-compact">
                      <table className="report-table report-table-compact">
                        <thead>
                          <tr>
                            <th>Month</th>
                            <th>Course income</th>
                            <th>All expenses</th>
                            <th>Net</th>
                          </tr>
                        </thead>
                        <tbody>
                          {courseCoverageMonths.map((month) => (
                            <Fragment key={`${month.key}-coverage`}>
                              <tr
                                className="report-click-row"
                                onClick={() =>
                                  setOpenCoverageMonths((current) => ({
                                    ...current,
                                    [month.key]: !current[month.key],
                                  }))
                                }
                              >
                                <td>{month.label}</td>
                                <td className="income-text">{formatCurrency(month.income)}</td>
                                <td className="expense-text">{formatCurrency(month.expense)}</td>
                                <td className={month.net >= 0 ? 'income-text' : 'expense-text'}>
                                  {formatCurrency(month.net)}
                                </td>
                              </tr>
                              {activeOpenCoverageMonths[month.key] && (
                                <tr>
                                  <td colSpan={4} className="report-expanded-cell">
                                    <div className="report-breakdown-grid compact">
                                      <div className="report-subtable">
                                        <div className="report-subtable-head">Course income</div>
                                        <table className="report-table nested report-table-compact">
                                          <tbody>
                                            {month.incomeRows.map((entry) => (
                                              <tr key={`${month.key}-coverage-income-${entry.label}-${entry.createdAt}`}>
                                                <td>{entry.label}</td>
                                                <td className="income-text">{formatCurrency(entry.amount)}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>

                                      <div className="report-subtable">
                                        <div className="report-subtable-head">All expenses</div>
                                        <table className="report-table nested report-table-compact">
                                          <tbody>
                                            {month.expenseRows.map((entry) => (
                                              <tr key={`${month.key}-coverage-expense-${entry.label}-${entry.createdAt}`}>
                                                <td>{entry.label}</td>
                                                <td className="expense-text">{formatCurrency(entry.amount)}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              <section className="report-card">
                <button
                  type="button"
                  className="report-section-head"
                  onClick={() => toggleReportSection(reportMode, 'summary')}
                >
                  <div>
                    <span className="report-eyebrow">Overview</span>
                    <h2>Monthly summary</h2>
                  </div>
                  <span>{activeReportSectionState.summary ? 'Hide' : 'Show'}</span>
                </button>

                {activeReportSectionState.summary && (
                  <div className="report-table-wrap report-table-wrap-compact">
                    <table className="report-table report-table-compact">
                      <thead>
                        <tr>
                          <th>Month</th>
                          <th>Income</th>
                          <th>Expense</th>
                          <th>Net</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeReportMonths.map((month) => (
                          <tr key={month.key}>
                            <td>{month.label}</td>
                            <td className="income-text">{formatCurrency(month.income)}</td>
                            <td className="expense-text">{formatCurrency(month.expense)}</td>
                            <td className={month.net >= 0 ? 'income-text' : 'expense-text'}>{formatCurrency(month.net)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {reportMode === 'all' && (
                <section className="report-card">
                  <button
                    type="button"
                    className="report-section-head"
                    onClick={() => toggleReportSection('all', 'expenseSplit')}
                  >
                    <div>
                      <span className="report-eyebrow">Expenses</span>
                      <h2>Expense split</h2>
                    </div>
                    <span>{reportSections.all.expenseSplit ? 'Hide' : 'Show'}</span>
                  </button>

                  {reportSections.all.expenseSplit && (
                    <div className="report-table-wrap">
                      <table className="report-table">
                        <thead>
                          <tr>
                            <th>Month</th>
                            <th>Course Excel</th>
                            <th>Regular expenses</th>
                          </tr>
                        </thead>
                        <tbody>
                          {expenseSplitMonths.map((month) => (
                            <Fragment key={month.key}>
                              <tr
                                className="report-click-row"
                                onClick={() =>
                                  setOpenExpenseSplitMonths((current) => ({
                                    ...current,
                                    [month.key]: !current[month.key],
                                  }))
                                }
                              >
                                <td>{month.label}</td>
                                <td className="expense-text">{formatCurrency(month.courseExcelExpense)}</td>
                                <td className="expense-text">{formatCurrency(month.regularExpense)}</td>
                              </tr>
                              {openExpenseSplitMonths[month.key] && (
                                <tr>
                                  <td colSpan={3} className="report-expanded-cell">
                                    <div className="report-breakdown-grid">
                                      <div className="report-subtable">
                                        <div className="report-subtable-head">Course Excel</div>
                                        <table className="report-table nested">
                                          <tbody>
                                            {month.courseExcelRows.map((entry) => (
                                              <tr key={`${month.key}-${entry.label}-course`}>
                                                <td>{entry.label}</td>
                                                <td className="expense-text">{formatCurrency(entry.amount)}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>

                                      <div className="report-subtable">
                                        <div className="report-subtable-head">Regular expenses</div>
                                        <table className="report-table nested">
                                          <tbody>
                                            {month.regularExpenseRows.map((entry) => (
                                              <tr key={`${month.key}-${entry.label}-regular`}>
                                                <td>{entry.label}</td>
                                                <td className="expense-text">{formatCurrency(entry.amount)}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              {reportMode === 'course' && (
                <section className="report-card">
                  <button
                    type="button"
                    className="report-section-head"
                    onClick={() => toggleReportSection('course', 'expenseSplit')}
                  >
                    <div>
                      <span className="report-eyebrow">Course excel</span>
                      <h2>Expense split</h2>
                    </div>
                    <span>{reportSections.course.expenseSplit ? 'Hide' : 'Show'}</span>
                  </button>

                  {reportSections.course.expenseSplit && (
                    <div className="report-table-wrap report-table-wrap-compact">
                      <table className="report-table report-table-compact">
                        <thead>
                          <tr>
                            <th>Month</th>
                            <th>Facebook ads</th>
                            <th>Rest</th>
                          </tr>
                        </thead>
                        <tbody>
                          {courseReportMonths.map((month) => {
                            const splitEntries = buildCourseExpenseSplit(month.entries)
                            const facebookAds = splitEntries.find((entry) => entry.label === 'Facebook ads')?.total ?? 0
                            const fixedCost = splitEntries.find((entry) => entry.label === 'Fixed cost')?.total ?? 0

                            return (
                              <Fragment key={`${month.key}-course-split`}>
                                <tr
                                  className="report-click-row"
                                  onClick={() =>
                                    setOpenCourseFixedCostMonths((current) => ({
                                      ...current,
                                      [month.key]: !current[month.key],
                                    }))
                                  }
                                >
                                  <td>{month.label}</td>
                                  <td className="expense-text">{formatCurrency(facebookAds)}</td>
                                  <td className="expense-text">{formatCurrency(fixedCost)}</td>
                                </tr>
                                {openCourseFixedCostMonths[month.key] && (
                                  <tr>
                                    <td colSpan={3} className="report-expanded-cell">
                                      <div className="report-breakdown-grid">
                                        <div className="report-subtable">
                                          <div className="report-subtable-head">Rest expense details</div>
                                          <table className="report-table nested">
                                            <tbody>
                                              {month.expenseRows
                                                .filter((row) => row.label.trim().toLowerCase() !== 'course excel facebook ads')
                                                .map((row, index) => (
                                                  <tr key={`${month.key}-rest-${row.label}-${index}`}>
                                                    <td>{row.label}</td>
                                                    <td className="expense-text">{formatCurrency(row.amount)}</td>
                                                  </tr>
                                                ))}
                                            </tbody>
                                          </table>
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </Fragment>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}

              <section className="report-card">
                <button
                  type="button"
                  className="report-section-head"
                  onClick={() => toggleReportSection(reportMode, 'details')}
                >
                  <div>
                    <span className="report-eyebrow">Breakdown</span>
                    <h2>Category totals by month</h2>
                  </div>
                  <span>{activeReportSectionState.details ? 'Hide' : 'Show'}</span>
                </button>

                {activeReportSectionState.details && (
                  <div className="report-month-stack">
                    {activeReportMonths.map((month) => (
                      <article className="report-month-card" key={month.key}>
                        <button
                          type="button"
                          className="report-month-head collapsible"
                          onClick={() => toggleReportMonth(reportMode, month.key)}
                          aria-expanded={Boolean(activeOpenReportMonths[month.key])}
                        >
                          <div>
                            <span className="report-month-label">Month</span>
                            <strong>{month.label}</strong>
                          </div>
                          <div className="report-month-totals">
                            <span>
                              Income <strong className="income-text">{formatCurrency(month.income)}</strong>
                            </span>
                            <span>
                              Expense <strong className="expense-text">{formatCurrency(month.expense)}</strong>
                            </span>
                          </div>
                          <span className="report-month-chevron" aria-hidden="true">
                            {activeOpenReportMonths[month.key] ? '−' : '+'}
                          </span>
                        </button>

                        {activeOpenReportMonths[month.key] && (
                          <div className="report-breakdown-grid compact">
                            <div className="report-subtable">
                              <div className="report-subtable-head">Income</div>
                              <table className="report-table nested report-table-compact">
                                <tbody>
                                  {month.entries
                                    .filter((entry) => entry.type === 'income')
                                    .map((entry) => (
                                      <tr key={`${month.key}-income-${entry.label}`}>
                                        <td>{entry.label}</td>
                                        <td className="income-text">{formatCurrency(entry.total)}</td>
                                      </tr>
                                    ))}
                                </tbody>
                              </table>
                            </div>

                            <div className="report-subtable">
                              <div className="report-subtable-head">Expense</div>
                              <table className="report-table nested report-table-compact">
                                <tbody>
                                  {month.entries
                                    .filter((entry) => entry.type === 'expense')
                                    .map((entry) => (
                                      <tr key={`${month.key}-expense-${entry.label}`}>
                                        <td>{entry.label}</td>
                                        <td className="expense-text">{formatCurrency(entry.total)}</td>
                                      </tr>
                                    ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </section>
          )}
        </main>

        <nav className="bottom-nav three-up">
          <button
            type="button"
            className={activeView === 'transactions' ? 'nav-item active' : 'nav-item'}
            onClick={() => setView('transactions')}
          >
            Trans.
          </button>
          <button
            type="button"
            className={activeView === 'accounts' ? 'nav-item active' : 'nav-item'}
            onClick={() => setView('accounts')}
          >
            Accounts
          </button>
          <button
            type="button"
            className={activeView === 'reports' ? 'nav-item active' : 'nav-item'}
            onClick={() => setView('reports')}
          >
            Reports
          </button>
        </nav>

        {composerOpen && (
          <section className="overlay-screen transaction-composer-overlay">
            <header className="overlay-header">
              <div className="header-spacer" />
              <div className="title-stack">
                <h2>{draft.mode === 'edit' ? 'Edit transaction' : draft.type[0].toUpperCase() + draft.type.slice(1)}</h2>
              </div>
              <button type="button" className="icon-button overlay-close-button" onClick={closeComposer} aria-label="Close transaction editor">
                ×
              </button>
            </header>

            <div className="overlay-body transaction-overlay">
              <div className="type-toggle compact-toggle">
                {(['income', 'expense', 'transfer'] as TransactionType[]).map((type) => (
                  <button
                    type="button"
                    key={type}
                    className={draft.type === type ? `toggle-chip ${type}` : 'toggle-chip'}
                    onClick={() => {
                      setDraft((current) => buildDraftForType(type, current.createdAt, current.date))
                      setAccountTarget(type === 'transfer' ? 'from' : 'account')
                      setComposerPanel(null)
                      setNoteSuggestionsOpen(false)
                    }}
                  >
                    {type}
                  </button>
                ))}
              </div>

              <div className="fields-panel">
                <div className="datetime-line">
                  <span>Date</span>
                  <input
                    type="date"
                    value={draft.date}
                    onChange={(event) => updateDraft('date', event.target.value)}
                  />
                </div>

                {draft.type === 'transfer' ? (
                  <>
                    <label className="compact-field">
                      <span>From</span>
                      <button
                        type="button"
                      className={accountTarget === 'from' && composerPanel === 'accounts' ? 'line-picker active' : 'line-picker'}
                      onClick={() => {
                        setAccountTarget('from')
                        setComposerPanel('accounts')
                        setNoteSuggestionsOpen(false)
                      }}
                      >
                        {accountsById[draft.fromAccountId]?.name ?? 'Choose account'}
                      </button>
                    </label>
                    <label className="compact-field">
                      <span>To</span>
                      <button
                        type="button"
                      className={accountTarget === 'to' && composerPanel === 'accounts' ? 'line-picker active' : 'line-picker'}
                      onClick={() => {
                        setAccountTarget('to')
                        setComposerPanel('accounts')
                        setNoteSuggestionsOpen(false)
                      }}
                      >
                        {accountsById[draft.toAccountId]?.name ?? 'Choose account'}
                      </button>
                    </label>
                  </>
                ) : (
                  <label className="compact-field">
                    <span>Account</span>
                    <button
                      type="button"
                    className={accountTarget === 'account' && composerPanel === 'accounts' ? 'line-picker active' : 'line-picker'}
                    onClick={() => {
                      setAccountTarget('account')
                      setComposerPanel('accounts')
                      setNoteSuggestionsOpen(false)
                    }}
                      >
                        {accountsById[draft.accountId]?.name ?? 'Choose account'}
                      </button>
                  </label>
                )}

                <div className="composer-balance-card">
                  <span>{composerBalanceLabel}</span>
                  <strong>{composerSelectedBalance === null ? 'Choose account' : formatCurrency(composerSelectedBalance)}</strong>
                </div>

                <label className="compact-field">
                  <span>Category</span>
                  <button
                    type="button"
                  className={composerPanel === 'categories' ? 'line-picker active' : 'line-picker'}
                  onClick={() => {
                    if (draft.type !== 'transfer') {
                      setComposerPanel('categories')
                    }
                    setNoteSuggestionsOpen(false)
                  }}
                >
                    {draft.category || 'Choose category'}
                  </button>
                </label>

                <label className="compact-field">
                  <span>Amount</span>
                  <input
                    inputMode="decimal"
                    value={draft.amount}
                    onChange={(event) => updateDraft('amount', event.target.value)}
                    placeholder="0.00"
                  />
                </label>

                <label className="compact-field note-field">
                  <span>Note</span>
                  <input
                    value={draft.note}
                    onChange={(event) => {
                      updateDraft('note', event.target.value)
                      setNoteSuggestionsOpen(true)
                    }}
                    onFocus={() => setNoteSuggestionsOpen(true)}
                    onBlur={closeNoteSuggestions}
                    placeholder="Note"
                  />
                  {noteSuggestionsOpen && filteredNoteSuggestions.length > 0 && (
                    <div className="note-suggestion-list">
                      {filteredNoteSuggestions.map((note) => (
                        <button
                          type="button"
                          className="note-suggestion-item"
                          key={note}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            updateDraft('note', note)
                            setNoteSuggestionsOpen(false)
                          }}
                        >
                          {note}
                        </button>
                      ))}
                    </div>
                  )}
                </label>

                <label className="compact-field description-field">
                  <span>Description</span>
                  <input
                    value={draft.description}
                    onChange={(event) => updateDraft('description', event.target.value)}
                    placeholder="Optional"
                  />
                </label>
              </div>
              {composerPanel === 'categories' && draft.type !== 'transfer' && (
                <div className="picker-sheet">
                  <div className="picker-head">
                    <span>Category</span>
                    <div className="picker-actions">
                      <button type="button" className="picker-icon-button" onClick={() => openCategoryEditor()}>
                        Edit
                      </button>
                      <button type="button" className="picker-close-button" onClick={() => setComposerPanel(null)}>
                        ×
                      </button>
                    </div>
                  </div>

                  <div className="compact-account-grid">
                    {orderedComposerCategories.map((category) => (
                      <button
                        type="button"
                        className={draft.category === category.name ? 'compact-account-tile selected' : 'compact-account-tile'}
                        key={category.id}
                        onClick={() => updateDraft('category', category.name)}
                      >
                        {category.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {composerPanel === 'accounts' && (
                <div className="picker-sheet">
                  <div className="picker-head">
                    <span>{draft.type === 'transfer' ? 'Accounts' : 'Accounts'}</span>
                    <div className="picker-actions">
                      <button type="button" className="picker-icon-button" onClick={() => openAccountEditor()}>
                        Edit
                      </button>
                      <button type="button" className="picker-close-button" onClick={() => setComposerPanel(null)}>
                        ×
                      </button>
                    </div>
                  </div>

                  <div className="compact-account-grid">
                    {orderedComposerAccounts.map((account) => {
                      const isSelected =
                        (draft.type !== 'transfer' && draft.accountId === account.id) ||
                        (draft.type === 'transfer' &&
                          ((accountTarget === 'from' && draft.fromAccountId === account.id) ||
                            (accountTarget === 'to' && draft.toAccountId === account.id)))

                      return (
                        <button
                          type="button"
                          className={isSelected ? 'compact-account-tile selected' : 'compact-account-tile'}
                          key={account.id}
                          onClick={() => applyAccountSelection(account.id)}
                        >
                          {account.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <button type="button" className="save-button" onClick={() => void saveTransaction()}>
                Save
              </button>

              {draft.mode === 'edit' && draft.id && (
                <button type="button" className="delete-button" onClick={() => void deleteCurrentTransaction()}>
                  Delete transaction
                </button>
              )}
            </div>
          </section>
        )}

        {searchOpen && (
          <section className="overlay-screen search-overlay">
            <header className="overlay-header">
              <button type="button" className="back-button" onClick={closeSearch}>
                ←
              </button>
              <h2>Search</h2>
              <div className="header-spacer" />
            </header>

            <div className="overlay-body search-screen">
              <div className="search-panel">
                <div className="search-input-wrap">
                  <span className="search-icon">⌕</span>
                  <input
                    value={searchQuery}
                    onChange={(event) => {
                      setSearchQuery(event.target.value)
                      setSelectedSearchFilter(null)
                    }}
                    placeholder="Search notes, accounts, categories"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      className="search-clear"
                      onClick={() => {
                        setSearchQuery('')
                        setSelectedSearchFilter(null)
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>

              {!selectedSearchFilter ? (
                <div className="search-suggestions">
                  {searchSuggestions.length === 0 ? (
                    <div className="empty-state">Type to search notes, accounts, and categories.</div>
                  ) : (
                    searchSuggestions.map((item) => (
                      <button
                        type="button"
                        className="search-note-row"
                        key={`${item.kind}:${item.value}`}
                        onClick={() => setSelectedSearchFilter({ kind: item.kind, value: item.value })}
                      >
                        <strong>{item.value}</strong>
                        <span>
                          {item.kind} {item.count}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              ) : (
                <>
                  <div className="summary-band">
                    <div>
                      <span>Income</span>
                      <strong className="income-text">{formatCurrency(selectedSearchSummary.income)}</strong>
                    </div>
                    <div>
                      <span>Expenses</span>
                      <strong className="expense-text">{formatCurrency(selectedSearchSummary.expense)}</strong>
                    </div>
                    <div>
                      <span>Total</span>
                      <strong>{formatCurrency(selectedSearchSummary.income - selectedSearchSummary.expense)}</strong>
                    </div>
                  </div>

                  <div className="search-results-head">
                    <strong>
                      {selectedSearchFilter.kind}: {selectedSearchFilter.value}
                    </strong>
                    <button type="button" className="inline-action" onClick={() => setSelectedSearchFilter(null)}>
                      Change
                    </button>
                  </div>

                  <div className="search-results">
                    {selectedSearchTransactions.map((transaction) => {
                      const targetAccountId = transaction.type === 'transfer' ? transaction.fromAccountId : transaction.accountId
                      const targetAccountName = targetAccountId ? (accountsById[targetAccountId]?.name ?? 'Unknown') : 'Unknown'
                      const balanceAtPoint = targetAccountId ? (transactionBalances[transaction.id] ?? 0) : 0

                      return (
                        <article
                          className="compact-transaction search-result-row transaction-row"
                          key={transaction.id}
                          onClick={() => openTransactionEditor(transaction)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault()
                              openTransactionEditor(transaction)
                            }
                          }}
                        >
                          <div className="compact-note-col">
                            <h3>{transaction.note || transaction.category || 'Uncategorized'}</h3>
                            <span className="search-result-date">{new Date(transaction.createdAt).toISOString().slice(0, 10)}</span>
                          </div>
                          <div className="compact-account-col">
                            <span className="account-name">{targetAccountName}</span>
                            <span className="account-balance">Bal: {formatCurrency(balanceAtPoint)}</span>
                          </div>
                          <div className="compact-amount-col">
                            <strong className={transaction.type === 'expense' ? 'expense-text' : 'income-text'}>
                              {transaction.type === 'expense' ? '-' : '+'}
                              {formatCurrency(transaction.amount)}
                            </strong>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                </>
              )}
            </div>
          </section>
        )}

        {accountEditorOpen && (
          <section className="overlay-screen">
            <header className="overlay-header">
              <button type="button" className="back-button" onClick={closeAccountEditor}>
                ←
              </button>
              <h2>{accountDraft.mode === 'edit' ? 'Edit Account' : 'Add Account'}</h2>
              <div className="header-spacer" />
            </header>

            <div className="overlay-body account-editor-body">
              <label className="editor-field">
                <span>Name</span>
                <input
                  value={accountDraft.name}
                  onChange={(event) => updateAccountDraft('name', event.target.value)}
                  placeholder="Account name"
                />
              </label>

              <label className="editor-field">
                <span>Opening amount</span>
                <input
                  inputMode="decimal"
                  value={accountDraft.openingBalance}
                  onChange={(event) => updateAccountDraft('openingBalance', event.target.value)}
                  placeholder="0.00"
                />
              </label>

              <button type="button" className="save-button" onClick={() => void saveAccount()}>
                Save account
              </button>

              {accountDraft.mode === 'edit' && (
                <button type="button" className="delete-button" onClick={() => void deleteAccount()}>
                  Delete account
                </button>
              )}
            </div>
          </section>
        )}

        {categoryEditorOpen && (
          <section className="overlay-screen">
            <header className="overlay-header">
              <button type="button" className="back-button" onClick={closeCategoryEditor}>
                ←
              </button>
              <h2>Manage Categories</h2>
              <div className="header-spacer" />
            </header>

            <div className="overlay-body account-editor-body">
              <label className="editor-field">
                <span>{categoryDraft.mode === 'edit' ? 'Edit category' : 'New category'}</span>
                <input
                  value={categoryDraft.name}
                  onChange={(event) => updateCategoryDraft('name', event.target.value)}
                  placeholder="Category name"
                />
              </label>

              <button type="button" className="save-button" onClick={() => void saveCategory()}>
                {categoryDraft.mode === 'edit' ? 'Save category' : 'Add category'}
              </button>

              {categoryDraft.mode === 'edit' && (
                <button type="button" className="ghost-button" onClick={() => setCategoryDraft(emptyCategoryDraft)}>
                  Cancel edit
                </button>
              )}

              <div className="category-list editor-list">
                {data.categories.map((category) => (
                  <div className="category-row" key={category.id}>
                    <button type="button" className="category-delete" onClick={() => void deleteCategory(category)} aria-label={`Delete ${category.name}`}>
                      −
                    </button>
                    <span>{category.name}</span>
                    <button
                      type="button"
                      className="category-edit"
                      onClick={() => setCategoryDraft({ id: category.id, name: category.name, mode: 'edit' })}
                    >
                      Edit
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

export default App
