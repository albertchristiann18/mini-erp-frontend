import { Link } from 'react-router-dom'

export function PnlReportTabs({ section, params }: { section: string; params: URLSearchParams }) {
  return (
    <nav aria-label="Reports" className="flex flex-wrap gap-4">
      {([['financial-position', 'Financial Position'], ['income-statement', 'Income Statement'], ['sales-expenses', 'Sales & Expenses'], ['pnl-performance', 'P&L Performance']] as const).map(([path, label]) => (
        <Link
          key={path}
          className="border-b-2 border-transparent py-2 aria-[current=page]:border-primary aria-[current=page]:font-semibold hover:underline"
          to={`/finance/reports/${path}?${params}`}
          aria-current={section === path ? 'page' : undefined}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}
