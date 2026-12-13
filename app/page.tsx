'use client'

import { useEffect, useMemo, useState, type FormEvent } from 'react'

type Account = Record<string, string>
type Transaction = Record<string, string | number>
type Store = { accounts: Account[]; transactions: Transaction[] }
type Tab = 'accounts' | 'transactions'

const REQUEST_TIMEOUT_MS = 15_000

async function requestStore(input: RequestInfo | URL, init?: RequestInit): Promise<Store> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(input, { ...init, signal: controller.signal })
    if (!response.ok) {
      throw new Error(`Account Services API returned ${response.status}`)
    }
    return await response.json() as Store
  } finally {
    window.clearTimeout(timeout)
  }
}

const accountFields = [
  ['cif', '客户号（CIF）'], ['number', '账户号码'], ['name', '账户名称'], ['type', '账户类型'],
  ['currency', '币种'], ['effectiveAvailable', '有效可用余额'], ['preferredCurrency', '首选币种'],
  ['preferredAvailable', '首选币种可用余额'], ['status', '账户状态'], ['country', '国家／地区'], ['iban', 'IBAN'],
  ['nomineeDetails', '代名人资料'], ['bicCode', 'BIC 代码'], ['registeredAddress', '注册地址'],
  ['currentBalance', '当前余额'], ['unclearedBalance', '未清算余额'],
  ['taxRegistrationNumber', '税务登记号码'], ['mailingAddress', '邮寄地址'],
] as const

const transactionFields = [
  ['accountNumber', '所属账户号码'],
  ['transactionDate', '交易日期'], ['valueDate', '入账日期'], ['narration', '交易说明'],
  ['reference', '交易参考编号'], ['debit', '支出金额'], ['credit', '收入金额'],
  ['transferType', '转账类型'], ['bankReference', '银行参考编号'],
  ['channelReference', '渠道参考编号'], ['customerReference', '客户参考编号'],
] as const

function blankAccount(): Account {
  return Object.fromEntries(accountFields.map(([key]) => [key, ['effectiveAvailable', 'preferredAvailable', 'currentBalance', 'unclearedBalance'].includes(key) ? '0.00' : '']))
}

function blankTransaction(accountNumber = ''): Transaction {
  const now = new Date()
  const date = `${String(now.getDate()).padStart(2, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${now.getFullYear()}`
  return { id: Date.now(), accountNumber, transactionDate: date, valueDate: date, narration: '', reference: '', debit: '0.00', credit: '0.00', transferType: '', bankReference: '', channelReference: '', customerReference: '' }
}

function transactionTime(value: Transaction) {
  const [day, month, year] = String(value.transactionDate).split('-').map(Number)
  return Date.UTC(year || 0, (month || 1) - 1, day || 1)
}

export default function AdminPage() {
  const [data, setData] = useState<Store | null>(null)
  const [tab, setTab] = useState<Tab>('accounts')
  const [accountDraft, setAccountDraft] = useState<Account | null>(null)
  const [accountOriginalNumber, setAccountOriginalNumber] = useState<string | null>(null)
  const [transactionDraft, setTransactionDraft] = useState<Transaction | null>(null)
  const [message, setMessage] = useState('')
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)

  async function load() {
    setLoadError('')
    setData(await requestStore('/api/proxy/admin/account-services', { cache: 'no-store' }))
  }

  useEffect(() => {
    void load().catch((error: unknown) => {
      console.error('[account-services-admin] Initial data load failed', error)
      setLoadError(error instanceof DOMException && error.name === 'AbortError'
        ? '连接客户网站数据接口超时，请稍后刷新重试。'
        : '无法连接客户网站数据接口。')
    })
  }, [])

  async function save(next: Store, success: string) {
    setSaving(true)
    try {
      const saved = await requestStore('/api/proxy/admin/account-services', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next),
      })
      setData(saved)
      setMessage(success)
    } catch (error) {
      console.error('[account-services-admin] Save failed', error)
      setMessage('保存失败，请重试。')
    } finally {
      setSaving(false)
    }
  }

  const sortedTransactions = useMemo(() => [...(data?.transactions ?? [])].sort((a, b) => transactionTime(b) - transactionTime(a) || Number(b.id) - Number(a.id)), [data])

  function submitAccount(event: FormEvent) {
    event.preventDefault()
    if (!data || !accountDraft) return
    const exists = accountOriginalNumber !== null
    const accounts = exists ? data.accounts.map((account) => account.number === accountOriginalNumber ? accountDraft : account) : [...data.accounts, accountDraft]
    setAccountDraft(null)
    void save({ ...data, accounts }, exists ? '账户资料已更新并同步。' : '新账户已添加并同步。')
  }

  function submitTransaction(event: FormEvent) {
    event.preventDefault()
    if (!data || !transactionDraft) return
    const exists = data.transactions.some((transaction) => String(transaction.id) === String(transactionDraft.id))
    const transactions = exists ? data.transactions.map((transaction) => String(transaction.id) === String(transactionDraft.id) ? transactionDraft : transaction) : [transactionDraft, ...data.transactions]
    setTransactionDraft(null)
    void save({ ...data, transactions }, exists ? '流水已更新并同步。' : '新流水已添加并同步。')
  }

  if (!data) return <main className="admin-shell"><div className="loading-card">{loadError || '正在载入 Account Services 数据…'}</div></main>

  return (
    <main className="admin-shell">
      <header className="admin-header"><div><span>内部数据管理</span><h1>账户服务管理后台</h1><p>管理客户页面的账户资料、余额和交易流水。保存后自动同步。</p></div><div className="sync-status"><i />同步已连接</div></header>
      {message ? <div className="notice" role="status">{message}</div> : null}
      <nav className="admin-tabs"><button className={tab === 'accounts' ? 'active' : ''} onClick={() => setTab('accounts')}>账户资料 <b>{data.accounts.length}</b></button><button className={tab === 'transactions' ? 'active' : ''} onClick={() => setTab('transactions')}>交易流水 <b>{data.transactions.length}</b></button></nav>

      {tab === 'accounts' ? <section className="panel"><div className="panel-heading"><div><h2>账户资料与余额</h2><p>管理账户摘要、账户详情和余额资料。</p></div><button className="primary" onClick={() => { setAccountOriginalNumber(null); setAccountDraft(blankAccount()) }}>＋ 新增账户</button></div><div className="table-wrap"><table><thead><tr><th>账户号码</th><th>账户名称</th><th>币种</th><th>当前余额</th><th>有效可用余额</th><th>状态</th><th>操作</th></tr></thead><tbody>{data.accounts.map((account) => <tr key={account.number}><td><strong>{account.number}</strong><small>客户号 {account.cif}</small></td><td>{account.name}</td><td>{account.currency}</td><td>{account.currentBalance}</td><td>{account.effectiveAvailable}</td><td><span className="status-pill">{account.status}</span></td><td className="actions"><button onClick={() => { setAccountOriginalNumber(account.number); setAccountDraft({ ...account }) }}>编辑</button><button className="danger-text" onClick={() => confirm('确定删除这个账户？') && void save({ ...data, accounts: data.accounts.filter((item) => item.number !== account.number) }, '账户已删除并同步。')}>删除</button></td></tr>)}</tbody></table></div></section> : null}

      {tab === 'transactions' ? <section className="panel"><div className="panel-heading"><div><h2>交易流水</h2><p>最新交易排在最上方；流水余额由系统自动计算。</p></div><button className="primary" onClick={() => setTransactionDraft(blankTransaction())}>＋ 新增流水</button></div><div className="table-wrap"><table><thead><tr><th>账户／币种</th><th>交易日期</th><th>交易说明</th><th>参考编号</th><th>支出</th><th>收入</th><th>操作</th></tr></thead><tbody>{sortedTransactions.map((transaction) => { const account = data.accounts.find((item) => item.number === String(transaction.accountNumber ?? '')); return <tr key={String(transaction.id)}><td><strong>{account?.currency ?? '—'}</strong><small>{transaction.accountNumber}</small></td><td>{transaction.transactionDate}</td><td className="narration">{transaction.narration}</td><td>{transaction.reference}</td><td>{transaction.debit}</td><td>{transaction.credit}</td><td className="actions"><button onClick={() => setTransactionDraft({ accountNumber: '', ...transaction })}>编辑</button><button className="danger-text" onClick={() => confirm('确定删除这笔流水？') && void save({ ...data, transactions: data.transactions.filter((item) => String(item.id) !== String(transaction.id)) }, '流水已删除并同步。')}>删除</button></td></tr> })}</tbody></table></div></section> : null}

      {accountDraft ? <div className="modal-backdrop"><form className="editor-modal wide" onSubmit={submitAccount}><header><div><span>账户资料</span><h2>{accountOriginalNumber ? '编辑账户资料' : '新增账户'}</h2></div><button type="button" className="close" onClick={() => setAccountDraft(null)}>×</button></header><div className="form-grid">{accountFields.map(([key, label]) => <label key={key} className={['registeredAddress', 'mailingAddress'].includes(key) ? 'full' : ''}><span>{label}</span><input required={['number', 'name', 'currency'].includes(key)} value={accountDraft[key] ?? ''} onChange={(event) => setAccountDraft({ ...accountDraft, [key]: event.target.value })} /></label>)}</div><footer><button type="button" onClick={() => setAccountDraft(null)}>取消</button><button className="primary" disabled={saving}>{saving ? '保存中…' : '保存并同步'}</button></footer></form></div> : null}

      {transactionDraft ? <div className="modal-backdrop"><form className="editor-modal" onSubmit={submitTransaction}><header><div><span>交易流水</span><h2>{data.transactions.some((item) => String(item.id) === String(transactionDraft.id)) ? '编辑流水' : '新增流水'}</h2></div><button type="button" className="close" onClick={() => setTransactionDraft(null)}>×</button></header><div className="form-grid">{transactionFields.map(([key, label]) => <label key={key} className={key === 'narration' ? 'full' : ''}><span>{label}</span>{key === 'accountNumber' ? <select required value={String(transactionDraft.accountNumber ?? '')} onChange={(event) => setTransactionDraft({ ...transactionDraft, accountNumber: event.target.value })}><option value="" disabled>请选择账户及币种</option>{data.accounts.map((account) => <option key={account.number} value={account.number}>{account.currency} · {account.number} · {account.name}</option>)}</select> : key === 'narration' ? <textarea required rows={4} value={String(transactionDraft[key] ?? '')} onChange={(event) => setTransactionDraft({ ...transactionDraft, [key]: event.target.value })} /> : <input required={['transactionDate', 'valueDate'].includes(key)} value={String(transactionDraft[key] ?? '')} onChange={(event) => setTransactionDraft({ ...transactionDraft, [key]: event.target.value })} />}</label>)}</div><aside>流水余额会根据所选账户、交易日期、支出金额和收入金额自动重新计算。</aside><footer><button type="button" onClick={() => setTransactionDraft(null)}>取消</button><button className="primary" disabled={saving}>{saving ? '保存中…' : '保存并同步'}</button></footer></form></div> : null}
    </main>
  )
}
