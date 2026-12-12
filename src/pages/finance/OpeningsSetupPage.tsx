import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '../../components/ui/button'
import { Empty, QueryState } from '../../components/ui/queryPrimitives'
import { useAuth } from '../../contexts/AuthContext'
import {
  useFinanceCashAccounts, useFinanceCutoff, useFinanceOpenings, useFinanceScopeOptions,
} from '../../hooks/api/useRecap'
import { currentPeriod, shiftPeriod } from '../../hooks/finance/financePeriod'
import { formatIDR } from '../../lib/utils'
import type { FinanceCashAccount, FinanceOpenings } from '../../types/finance'
import { OpeningsSetupForm } from './OpeningsSetupForm'

const scalarLines = {
  sales_receivable: 'Sales receivable',
  upcoming_inventory: 'Upcoming inventory',
  equipment: 'Equipment',
  loans_given: 'Loans given',
  other_receivable: 'Other receivable',
  other_payable: 'Other payable',
  retained_earnings: 'Retained earnings',
} as const

interface BalanceListProps {
  title: string
  rows: { label: string; amount: `${number}` | null }[]
}

function BalanceList({ title, rows }: BalanceListProps) {
  return (
    <div className="rounded-md border p-4">
      <h3 className="mb-2 font-medium">{title}</h3>
      {rows.length ? (
        <dl className="divide-y text-sm">
          {rows.map(({ label, amount }, index) => (
            <div key={`${label}-${index}`} className="flex justify-between gap-4 py-2">
              <dt>{label}</dt>
              <dd className="text-right tabular-nums">{amount === null ? '—' : formatIDR(amount)}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="text-sm text-muted-foreground">No balances recorded.</p>}
    </div>
  )
}

interface SavedBalancesProps {
  openings: FinanceOpenings
  accounts: FinanceCashAccount[]
}

function SavedBalances({ openings, accounts }: SavedBalancesProps) {
  return (
    <section aria-labelledby="saved-openings" className="space-y-4">
      <div>
        <h2 id="saved-openings" className="text-lg font-semibold">Saved opening balances</h2>
        <p className="text-sm text-muted-foreground">Opening period {openings.period}</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <BalanceList title="Cash accounts" rows={openings.accounts.map(({ account, amount }) => ({
          label: accounts.find(option => option.id === account)?.name ?? account, amount,
        }))} />
        <BalanceList title="Financial Position" rows={Object.keys(scalarLines).map(key => {
          const line = key as keyof typeof scalarLines
          return { label: scalarLines[line], amount: openings.lines[line] }
        })} />
        <BalanceList title="Loans" rows={(openings.lines.loans ?? []).map(({ who, amount }) => ({ label: who, amount }))} />
        <BalanceList title="Capital" rows={(openings.lines.capital ?? []).map(({ who, amount }) => ({ label: who, amount }))} />
      </div>
    </section>
  )
}

export default function OpeningsSetupPage() {
  const [search] = useSearchParams()
  const { user } = useAuth()
  const scopes = useFinanceScopeOptions()
  const entity = scopes.data?.entities.find(option => option.id === search.get('entity'))
  const openings = useFinanceOpenings(entity?.id ?? '')
  const canSetUp = user?.role === 'admin' && openings.data?.has_openings === false
  const cutoff = useFinanceCutoff(canSetUp)
  const accounts = useFinanceCashAccounts(entity?.id, !!entity && (canSetUp || openings.data?.has_openings === true))
  const recapSearch = new URLSearchParams(search)
  recapSearch.delete('entity')
  if (entity && !recapSearch.has('scope')) recapSearch.set('scope', `entity:${entity.id}`)

  return (
    <div className="space-y-5">
      <Button asChild variant="outline">
        <Link to={{ pathname: '/finance/recap', search: recapSearch.toString() }}>Back to Recap</Link>
      </Button>
      <div>
        <h1 className="text-2xl font-semibold">Opening Balances</h1>
        {entity && <p className="text-sm text-muted-foreground">{entity.name}</p>}
      </div>
      <QueryState query={scopes}>
        {() => entity ? (
          <QueryState query={openings}>
            {data => data.has_openings ? (
              <QueryState query={accounts}>
                {options => <SavedBalances openings={data} accounts={options} />}
              </QueryState>
            ) : canSetUp ? (
              <QueryState query={cutoff}>
                {companyCutoff => (
                  <QueryState query={accounts}>
                    {options => <OpeningsSetupForm
                      key={entity.id}
                      entity={entity.id}
                      accounts={options}
                      latestPeriod={shiftPeriod(currentPeriod(companyCutoff), -1)}
                    />}
                  </QueryState>
                )}
              </QueryState>
            ) : <Empty message="An admin needs to set up opening balances for this entity." />}
          </QueryState>
        ) : <Empty message="Select a business entity in Recap to set up opening balances." />}
      </QueryState>
    </div>
  )
}
