import type { ComponentProps } from 'react'
import { CirclePlus } from 'lucide-react'
import { DealList } from '@/components/deals/deal-list'
import { formatMoney } from '@/lib/config'
import { ACTIVE_PROJECT_STAGES, Deal, OPEN_DEAL_STAGES, WorkspaceSettings } from '@/lib/crm-types'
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
  const projects = deals.filter((d) => ACTIVE_PROJECT_STAGES.includes(d.stage))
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
            Across {openDeals.length} open deal{openDeals.length === 1 ? '' : 's'}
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
          <span className="metric-label">Active projects</span>
          <strong className="tabular-nums">{formatMoney(pipelineAmount(projects), settings)}</strong>
          <small>
            {projects.length} signed, not completed
          </small>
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
