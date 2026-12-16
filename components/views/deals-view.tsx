import type { ComponentProps } from 'react'
import { CirclePlus } from 'lucide-react'
import { DealList } from '@/components/deals/deal-list'
import { formatMoney } from '@/lib/config'
import { Deal, OPEN_DEAL_STAGES, WorkspaceSettings, isPmStage } from '@/lib/crm-types'
import { pipelineAmount } from '@/lib/pipeline'

type ListProps = ComponentProps<typeof DealList>

interface Props {
  deals: Deal[]
  settings: WorkspaceSettings
  onNewDeal: () => void
  onOpenDeal: ListProps['onOpenDeal']
  onEditDeal: ListProps['onEditDeal']
  onMoveDealStage: ListProps['onMoveDealStage']
  onDeleteDeal: ListProps['onDeleteDeal']
  onOpenNotes: ListProps['onOpenNotes']
}

export function DealsView({
  deals,
  settings,
  onNewDeal,
  onOpenDeal,
  onEditDeal,
  onMoveDealStage,
  onDeleteDeal,
  onOpenNotes,
}: Props) {
  const openDeals = deals.filter((d) => OPEN_DEAL_STAGES.includes(d.stage))
  const closingDeals = deals.filter((d) => d.stage === 'Proposal')
  // Closed = contract signed, so every PM stage (Closed…Completed) counts as closed
  const wonDealsCount = deals.filter((d) => isPmStage(d.stage)).length
  const winRate = deals.length > 0 ? `${Math.round((wonDealsCount / deals.length) * 100)}%` : '0%'
  const totalPipelineAmount = pipelineAmount(openDeals)
  const expectedCloseAmount = pipelineAmount(closingDeals)

  return (
    <>
      <section className="page-heading">
        <div>
          <h1>Deals</h1>
          <p className="subcopy">
            Every deal in one list. Filter by stage, or change a deal’s stage from its row.
          </p>
        </div>
        {deals.length > 0 && (
          <button className="primary-button" onClick={onNewDeal}>
            <CirclePlus size={17} />
            <span>New deal</span>
          </button>
        )}
      </section>

      {/* Deal Metrics Summary */}
      <section className="deal-summary">
        <div>
          <span className="metric-label">Open deals</span>
          <strong>{openDeals.length}</strong>
          <small>In {OPEN_DEAL_STAGES.join(', ').replace(/, ([^,]*)$/, ' or $1')}</small>
        </div>
        <div>
          <span className="metric-label">Pipeline value</span>
          <strong className="tabular-nums">
            {formatMoney(totalPipelineAmount, settings)}
          </strong>
          <small>
            {deals.length === 0 ? 'No active pipeline' : `Across ${deals.length} deal${deals.length === 1 ? '' : 's'} in total`}
          </small>
        </div>
        <div>
          <span className="metric-label">Expected close</span>
          <strong className="tabular-nums">
            {formatMoney(expectedCloseAmount, settings)}
          </strong>
          <small>
            {closingDeals.length} deal{closingDeals.length === 1 ? '' : 's'} closing soon
          </small>
        </div>
        <div>
          <span className="metric-label">Close rate</span>
          <strong>{winRate}</strong>
          <small>Closed / total</small>
        </div>
      </section>

      <DealList
        deals={deals}
        settings={settings}
        onOpenDeal={onOpenDeal}
        onEditDeal={onEditDeal}
        onAddDealClick={onNewDeal}
        onMoveDealStage={onMoveDealStage}
        onDeleteDeal={onDeleteDeal}
        onOpenNotes={onOpenNotes}
      />
    </>
  )
}
