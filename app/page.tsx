'use client'

import { useEffect, useMemo, useState } from 'react'
import { OperatorGate } from '@/components/auth/operator-gate'
import { SetupWizard } from '@/components/auth/setup-wizard'
import { CommandPalette } from '@/components/command-palette/command-palette'
import type { PaletteCommands } from '@/components/command-palette/palette-items'
import { DealDetail } from '@/components/deals/deal-detail'
import { DataToggle } from '@/components/dev/data-toggle'
import { CalendarFeedModal } from '@/components/modals/calendar-feed-modal'
import { ClientModal } from '@/components/modals/client-modal'
import { ClientPreviewModal } from '@/components/modals/client-preview-modal'
import { DealModal } from '@/components/modals/deal-modal'
import { FollowUpModal } from '@/components/modals/follow-up-modal'
import { NotesModal } from '@/components/modals/notes-modal'
import { ProfileModal } from '@/components/modals/profile-modal'
import { ShortcutsModal } from '@/components/modals/shortcuts-modal'
import { OpenAccessWarning } from '@/components/shell/open-access-warning'
import { Sidebar } from '@/components/shell/sidebar'
import { Topbar } from '@/components/shell/topbar'
import { ToastHUD } from '@/components/ui/toast-hud'
import { ClientsView } from '@/components/views/clients-view'
import { DealsView } from '@/components/views/deals-view'
import { HomeView } from '@/components/views/home-view'
import { SettingsView } from '@/components/views/settings-view'
import { currentWork } from '@/lib/client-work'
import { Contact, Deal, FollowUpItem } from '@/lib/crm-types'
import { safeReturnTo } from '@/lib/oauth/return-to'
import { bindingLabel } from '@/lib/shortcuts'
import { useGlobalShortcuts } from '@/lib/use-global-shortcuts'
import { useModKey } from '@/lib/use-mod-key'
import { useShortcuts } from '@/lib/use-shortcuts'
import { useToasts } from '@/lib/use-toasts'
import { useViewRoute } from '@/lib/use-view-route'
import { useWorkspace } from '@/lib/use-workspace'

/** The one modal that is open, with what it is about. The palette is separate: it opens over a modal. */
type OpenModal =
  | { type: 'deal'; deal?: Deal; clientName?: string }
  | { type: 'client'; client?: Contact }
  | { type: 'client-preview'; clientId: string }
  | { type: 'follow-up'; followUp: FollowUpItem }
  | { type: 'notes'; dealId: string }
  | { type: 'shortcuts' }
  | { type: 'profile'; passcode?: boolean }
  | { type: 'calendar-feed' }

export default function Page() {
  const modKey = useModKey()
  const shortcuts = useShortcuts()
  const { activeView, openDealId, dealReturnView, navigate, openDeal: openDealRoute, closeDeal } = useViewRoute()
  const { toasts, addToast, dismissToast } = useToasts()
  const workspace = useWorkspace(addToast)
  const { deals, contacts, followUps, settings, isLoading, hasData, authRequired, isAuthenticated, isSetupComplete } =
    workspace

  const [modal, setModal] = useState<OpenModal | null>(null)
  const [isPaletteOpen, setIsPaletteOpen] = useState(false)

  const isLocked = authRequired && !isAuthenticated
  const isReady = !isLoading && isSetupComplete && !isLocked
  const openedDeal = openDealId ? deals.find((d) => d.id === openDealId) : undefined

  const closeModal = () => setModal(null)
  const openDeal = (deal: Deal) => openDealRoute(deal.id)
  const openNotes = (deal: Deal) => setModal({ type: 'notes', dealId: deal.id })
  const newDeal = () => setModal({ type: 'deal' })
  const editDeal = (deal: Deal) => setModal({ type: 'deal', deal })
  const newClient = () => setModal({ type: 'client' })
  const editClient = (client: Contact) => setModal({ type: 'client', client })

  // ?next=/oauth/authorize… (an app asking for OAuth access): once unlocked, go back to its consent page
  useEffect(() => {
    if (!isReady) return
    const target = safeReturnTo(new URL(window.location.href).searchParams.get('next'), window.location.origin)
    if (!target) return
    // If the server still sees no session it sends us straight back: go once, never loop
    const key = 'crm:oauth-return'
    if (sessionStorage.getItem(key) === target) return
    sessionStorage.setItem(key, target)
    window.location.replace(target)
  }, [isReady])

  // The open deal is gone (deleted, or an old link). Wait for the data before deciding.
  useEffect(() => {
    if (hasData && activeView === 'Deal' && !openedDeal) navigate(dealReturnView, 'replace')
  }, [hasData, activeView, openedDeal, dealReturnView, navigate])

  useGlobalShortcuts({
    enabled: isReady,
    togglePalette: () => setIsPaletteOpen((open) => !open),
    onEscape: activeView === 'Deal' ? closeDeal : undefined,
    actions: {
      help: () => setModal({ type: 'shortcuts' }),
      newDeal,
      newClient,
      goHome: () => navigate('Home'),
      goDeals: () => navigate('Deals'),
      goClients: () => navigate('Clients'),
      goSettings: () => navigate('Settings'),
    },
  })

  const paletteCommands = useMemo<PaletteCommands>(
    () => ({
      navigate,
      newDeal: () => setModal({ type: 'deal' }),
      newClient: () => setModal({ type: 'client' }),
      showShortcuts: () => setModal({ type: 'shortcuts' }),
      openDeal: (deal) => {
        setModal(null)
        openDealRoute(deal.id)
      },
      openClient: (client) => {
        navigate('Clients')
        setModal({ type: 'client-preview', clientId: client.id })
      },
      openNotes: (dealId) => setModal({ type: 'notes', dealId }),
    }),
    [navigate, openDealRoute]
  )

  if (isLoading) {
    return (
      <div className="min-h-screen w-full bg-[#f7f8fa] flex flex-col items-center justify-center gap-3" role="status">
        <div className="w-8 h-8 rounded-full border-2 border-[#266df0] border-t-transparent animate-spin" />
        <p className="text-xs text-slate-600">Loading workspace…</p>
      </div>
    )
  }

  if (!isSetupComplete) {
    return (
      <SetupWizard
        envAuthRequired={authRequired}
        openToNetwork={workspace.openToNetwork}
        onSetupComplete={(claimed) => {
          workspace.unlock()
          addToast(`Welcome to your workspace, ${claimed.operatorName}!`)
        }}
      />
    )
  }

  if (isLocked) {
    return <OperatorGate operatorName={settings.operatorName} onAuthenticated={workspace.unlock} />
  }

  const renderView = () => {
    if (activeView === 'Deal' && openedDeal) {
      return (
        <DealDetail
          deal={openedDeal}
          settings={settings}
          onBack={closeDeal}
          onEdit={editDeal}
          onOpenNotes={openNotes}
          onMoveStage={workspace.moveDealStage}
          onTaskChange={workspace.changeTask}
          onInvoiceChange={workspace.changeInvoice}
          onError={(message) => addToast(message, undefined, 'warning')}
        />
      )
    }
    if (activeView === 'Deals') {
      return (
        <DealsView
          deals={deals}
          settings={settings}
          onNewDeal={newDeal}
          onOpenDeal={openDeal}
          onEditDeal={editDeal}
          onMoveDealStage={workspace.moveDealStage}
          onDeleteDeal={workspace.deleteDeal}
          onOpenNotes={openNotes}
        />
      )
    }
    if (activeView === 'Clients') {
      return (
        <ClientsView
          clients={contacts}
          deals={deals}
          settings={settings}
          onAddClient={newClient}
          onPreviewClient={(client) => setModal({ type: 'client-preview', clientId: client.id })}
          onEditClient={editClient}
          onCreateDeal={(client) => setModal({ type: 'deal', clientName: client.name })}
          onDeleteClient={workspace.deleteClient}
        />
      )
    }
    if (activeView === 'Settings') {
      return (
        <SettingsView
          settings={settings}
          authRequired={authRequired}
          deals={deals}
          contacts={contacts}
          followUps={followUps}
          addToast={addToast}
          onLock={workspace.lock}
          onEditProfile={() => setModal({ type: 'profile' })}
          onShowCalendarFeed={() => setModal({ type: 'calendar-feed' })}
          onRestored={workspace.loadData}
        />
      )
    }
    return (
      <HomeView
        operatorName={settings.operatorName}
        deals={deals}
        followUps={followUps}
        onOpenDeal={openDeal}
        onToggleFollowUp={workspace.toggleFollowUp}
        onEditFollowUp={(followUp) => setModal({ type: 'follow-up', followUp })}
        onDeleteFollowUp={workspace.deleteFollowUp}
        onNewDeal={newDeal}
        onShowDeals={() => navigate('Deals')}
      />
    )
  }

  const renderModal = () => {
    switch (modal?.type) {
      case 'deal':
        return (
          <DealModal
            deal={modal.deal}
            clientName={modal.clientName}
            clients={contacts}
            settings={settings}
            onClose={closeModal}
            onAdd={workspace.addDeal}
            onUpdate={workspace.updateDeal}
          />
        )
      case 'client':
        return (
          <ClientModal
            client={modal.client}
            onClose={closeModal}
            onAdd={workspace.addClient}
            onUpdate={workspace.updateClient}
          />
        )
      case 'client-preview': {
        const client = contacts.find((c) => c.id === modal.clientId)
        if (!client) return null
        return (
          <ClientPreviewModal
            client={client}
            work={currentWork(deals, client.id)}
            onClose={closeModal}
            onEdit={() => editClient(client)}
            onOpenDeal={(deal) => {
              closeModal()
              openDeal(deal)
            }}
          />
        )
      }
      case 'follow-up':
        return <FollowUpModal followUp={modal.followUp} onClose={closeModal} onUpdate={workspace.updateFollowUp} />
      case 'notes': {
        const deal = deals.find((d) => d.id === modal.dealId)
        if (!deal) return null
        return (
          <NotesModal
            deal={deal}
            deals={deals}
            onSwitch={(dealId) => setModal({ type: 'notes', dealId })}
            onClose={closeModal}
            onSave={workspace.saveNotes}
          />
        )
      }
      case 'shortcuts':
        return <ShortcutsModal onClose={closeModal} />
      case 'profile':
        return (
          <ProfileModal
            settings={settings}
            focusPasscode={modal.passcode}
            onClose={closeModal}
            onSaved={(updated) => {
              workspace.setSettings(updated)
              addToast('Preferences saved')
              // A first passcode turns the lock on
              workspace.loadData()
            }}
          />
        )
      case 'calendar-feed':
        return <CalendarFeedModal onClose={closeModal} />
      default:
        return null
    }
  }

  return (
    <div className="app-shell">
      <Sidebar
        operatorName={settings.operatorName}
        activeView={activeView}
        clientCount={contacts.length}
        dealCount={deals.length}
        onNavigate={navigate}
      />

      <main className="main-content">
        <Topbar
          operatorName={settings.operatorName}
          activeView={activeView}
          openedDealTitle={activeView === 'Deal' ? openedDeal?.title : undefined}
          dealReturnView={dealReturnView}
          searchKey={bindingLabel(shortcuts.palette, modKey)}
          onBack={closeDeal}
          onSearch={() => setIsPaletteOpen(true)}
          onProfile={() => navigate('Settings')}
        />
        <div className="content-wrap">
          {workspace.openToNetwork && (
            <OpenAccessWarning onSetPasscode={() => setModal({ type: 'profile', passcode: true })} />
          )}
          {renderView()}
        </div>
      </main>

      {process.env.NODE_ENV !== 'production' && <DataToggle />}

      {renderModal()}

      {isPaletteOpen && (
        <CommandPalette
          deals={deals}
          clients={contacts}
          commands={paletteCommands}
          onClose={() => setIsPaletteOpen(false)}
        />
      )}

      <ToastHUD toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
