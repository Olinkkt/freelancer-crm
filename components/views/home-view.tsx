import type { ComponentProps } from 'react'
import { ProjectsOverview } from '@/components/home/projects-overview'
import { TodayList } from '@/components/home/today-list'
import { getDynamicGreeting, getFormattedToday } from '@/lib/date-utils'
import { Deal, FollowUpItem, OPEN_DEAL_STAGES } from '@/lib/crm-types'
import { buildProjects } from '@/lib/home/projects'
import { buildToday, buildUpcoming } from '@/lib/home/today'

type TodayProps = ComponentProps<typeof TodayList>

interface Props {
  operatorName: string
  deals: Deal[]
  followUps: FollowUpItem[]
  onOpenDeal: TodayProps['onOpenDeal']
  onToggleFollowUp: TodayProps['onToggleFollowUp']
  onEditFollowUp: TodayProps['onEditFollowUp']
  onDeleteFollowUp: TodayProps['onDeleteFollowUp']
  onNewDeal: () => void
  onShowDeals: () => void
}

export function HomeView({
  operatorName,
  deals,
  followUps,
  onOpenDeal,
  onToggleFollowUp,
  onEditFollowUp,
  onDeleteFollowUp,
  onNewDeal,
  onShowDeals,
}: Props) {
  return (
    <>
      <section className="home-heading">
        <h1>{getDynamicGreeting(operatorName.trim().split(' ')[0])}</h1>
        <p className="eyebrow">{getFormattedToday()}</p>
      </section>

      <div className="home-grid">
        <TodayList
          groups={buildToday(deals, followUps)}
          onOpenDeal={onOpenDeal}
          onToggleFollowUp={onToggleFollowUp}
          onEditFollowUp={onEditFollowUp}
          onDeleteFollowUp={onDeleteFollowUp}
          onAddDeal={onNewDeal}
          upcoming={buildUpcoming(deals)}
        />
        <ProjectsOverview rows={buildProjects(deals)} onOpenDeal={onOpenDeal} onAddDeal={onNewDeal} />
      </div>

      <footer className="home-footer">
        <button type="button" className="home-pipeline" onClick={onShowDeals}>
          {OPEN_DEAL_STAGES.map((stage) => {
            const n = deals.filter((d) => d.stage === stage).length
            // "Qualified" is an adjective, so it has no plural
            return `${n} ${stage.toLowerCase()}${n === 1 || stage === 'Qualified' ? '' : 's'}`
          }).join(' · ')}
        </button>
        <button type="button" className="text-button" onClick={onNewDeal}>
          + New deal
        </button>
      </footer>
    </>
  )
}
