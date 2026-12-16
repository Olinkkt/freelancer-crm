'use client'

import { useState, useEffect } from 'react'
import { getDynamicGreeting } from '@/lib/date-utils'
import { Deal, Contact, FollowUpItem, OPEN_DEAL_STAGES } from '@/lib/crm-types'
import { useModKey } from '@/lib/use-mod-key'
import { CommandPalette, PaletteActionType } from '@/components/command-palette/command-palette'
import { currentWork } from '@/lib/client-work'
import { NotesModal } from '@/components/modals/notes-modal'
import { ShortcutsModal } from '@/components/modals/shortcuts-modal'
import { NewDealModal } from '@/components/modals/new-deal-modal'
import { NewContactModal } from '@/components/modals/new-contact-modal'
import { ContactPreviewModal } from '@/components/modals/contact-preview-modal'
import { EditFollowUpModal } from '@/components/modals/edit-follow-up-modal'
import { useShortcuts } from '@/lib/use-shortcuts'
import { useGlobalShortcuts } from '@/lib/use-global-shortcuts'
import { useToasts } from '@/lib/use-toasts'
import { bindingLabel } from '@/lib/shortcuts'
import { pipelineAmount } from '@/lib/pipeline'
import { EditSettingsModal } from '@/components/modals/edit-settings-modal'
import { DealDetail } from '@/components/deals/deal-detail'
import { DataToggle } from '@/components/dev/data-toggle'
import { ToastHUD } from '@/components/ui/toast-hud'
import { OperatorGate } from '@/components/auth/operator-gate'
import { SetupWizard } from '@/components/auth/setup-wizard'
import { Sidebar } from '@/components/shell/sidebar'
import { Topbar } from '@/components/shell/topbar'
import { ClientsView } from '@/components/views/clients-view'
import { DealsView } from '@/components/views/deals-view'
import { HomeView } from '@/components/views/home-view'
import { SettingsView } from '@/components/views/settings-view'
import { useWorkspace } from '@/lib/use-workspace'
import { safeReturnTo } from '@/lib/oauth/return-to'

export default function Page() {
  const modKey = useModKey()
  const shortcuts = useShortcuts()
  // Navigation & View State
  const [activeView, setActiveView] = useState<string>('Home')
  /** Deal shown in the 'Deal' view, and the view Back returns to */
  const [openDealId, setOpenDealId] = useState<string | null>(null)
  const [dealReturnView, setDealReturnView] = useState<string>('Deals')

  const [greeting, setGreeting] = useState<string>('')


  /** Search text of the Clients view (set by the palette when you pick a client) */
  const [contactSearch, setContactSearch] = useState('')
  // Modals State
  const [isPaletteOpen, setIsPaletteOpen] = useState(false)
  /** Deal whose notes the palette should open on (set by "Notes" on a deal row) */
  const [notesDealId, setNotesDealId] = useState<string | null>(null)
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false)
  const [isNewDealOpen, setIsNewDealOpen] = useState(false)
  const [isNewContactOpen, setIsNewContactOpen] = useState(false)
  const [prefilledClient, setPrefilledClient] = useState<string | undefined>(undefined)

  // Editing state for entities
  const [editingDeal, setEditingDeal] = useState<Deal | null>(null)
  const [editingContact, setEditingContact] = useState<Contact | null>(null)
  const [previewContact, setPreviewContact] = useState<Contact | null>(null)
  const [editingFollowUp, setEditingFollowUp] = useState<FollowUpItem | null>(null)
  const [isEditSettingsOpen, setIsEditSettingsOpen] = useState(false)
  const [settingsModalInitialTab, setSettingsModalInitialTab] = useState<'profile' | 'calendar'>('profile')

  const { toasts, addToast, dismissToast } = useToasts()

  const {
    deals,
    contacts,
    followUps,
    completedFollowUps,
    isLoading,
    authRequired,
    isAuthenticated,
    setIsAuthenticated,
    isSetupComplete,
    setIsSetupComplete,
    currentSettings,
    setCurrentSettings,
    loadData,
    handleAddDeal,
    handleAddContact,
    handleUpdateDeal,
    handleUpdateContact,
    handleUpdateFollowUp,
    handleDeleteDeal,
    handleDeleteContact,
    handleDeleteFollowUp,
    handleMoveDealStage,
    handleChecklistChange,
    toggleFollowUp,
    handleLockWorkspace,
  } = useWorkspace(addToast)

  // Greeting follows the operator's name, including after it is edited in Settings
  useEffect(() => {
    if (!currentSettings.isClaimed) return
    setGreeting(getDynamicGreeting(currentSettings.operatorName.trim().split(' ')[0]))
  }, [currentSettings])

  // ?next=/oauth/authorize… (an app asking for OAuth access): once unlocked, go back to its consent page
  useEffect(() => {
    if (isLoading || !isSetupComplete || (authRequired && !isAuthenticated)) return
    const target = safeReturnTo(new URL(window.location.href).searchParams.get('next'), window.location.origin)
    if (!target) return
    // If the server still sees no session it sends us straight back: go once, never loop
    const key = 'crm:oauth-return'
    if (sessionStorage.getItem(key) === target) return
    sessionStorage.setItem(key, target)
    window.location.replace(target)
  }, [isLoading, isSetupComplete, authRequired, isAuthenticated])

  // ?settings=open deep link opens the settings modal
  useEffect(() => {
    if (typeof window === 'undefined') return
    const url = new URL(window.location.href)
    if (url.searchParams.get('settings') !== 'open') return
    setIsEditSettingsOpen(true)
    url.searchParams.delete('settings')
    window.history.replaceState({}, '', url.pathname + url.search + url.hash)
  }, [])

  useGlobalShortcuts({
    activeView,
    dealReturnView,
    isPaletteOpen,
    notesDealId,
    isShortcutsOpen,
    isNewDealOpen,
    isNewContactOpen,
    isRowModalOpen: previewContact !== null || editingFollowUp !== null || isEditSettingsOpen,
    setActiveView,
    setOpenDealId,
    setIsPaletteOpen,
    setIsShortcutsOpen,
    setIsNewDealOpen,
    setIsNewContactOpen,
    addToast,
  })

  // Clicking a deal opens its in-app subpage; Back / Esc returns to where you were
  const openDeal = (deal: Deal) => {
    setOpenDealId(deal.id)
    if (activeView !== 'Deal') setDealReturnView(activeView)
    setActiveView('Deal')
  }
  const closeDeal = () => {
    setOpenDealId(null)
    setActiveView(dealReturnView)
  }
  const openedDeal = openDealId ? deals.find((d) => d.id === openDealId) ?? null : null

  // The open deal was deleted (here or from the palette): go back
  useEffect(() => {
    if (activeView === 'Deal' && !openedDeal) setActiveView(dealReturnView)
  }, [activeView, openedDeal, dealReturnView])

  // Deal notes open in their own light modal
  const openDealNotes = (deal: Deal) => setNotesDealId(deal.id)

  // Handle Command Palette Selection
  const handlePaletteAction = (actionType: PaletteActionType, payload?: any) => {
    switch (actionType) {
      case 'navigate':
        if (typeof payload === 'string') {
          setActiveView(payload)
          addToast(`Navigated to ${payload}`)
        }
        break
      case 'new_deal':
        setIsNewDealOpen(true)
        break
      case 'new_contact':
        setIsNewContactOpen(true)
        break
      case 'show_shortcuts':
        setIsShortcutsOpen(true)
        break
      case 'open_deal':
        if (payload?.id) {
          openDeal(payload)
        }
        break
      case 'open_contact':
        setActiveView('Clients')
        if (payload?.name) setContactSearch(payload.name)
        break
      case 'open_deal_notes':
        setNotesDealId(payload)
        break
      case 'open_scratchpad':
        setIsPaletteOpen(true)
        break
      default:
        break
    }
  }

  const openDeals = deals.filter((d) => OPEN_DEAL_STAGES.includes(d.stage))


  if (isLoading) {
    return (
      <div className="min-h-screen w-full bg-[#f7f8fa] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-[#266df0] border-t-transparent animate-spin" />
          <p className="text-xs text-[#8f99a8] font-mono">Initializing workspace...</p>
        </div>
      </div>
    )
  }

  // 1. FIRST-RUN SETUP WIZARD (Claim workspace)
  if (!isSetupComplete) {
    return (
      <SetupWizard
        envAuthRequired={authRequired}
        onSetupComplete={(newSettings) => {
          setCurrentSettings(newSettings)
          setIsSetupComplete(true)
          setIsAuthenticated(true)
          loadData()
          addToast(`Welcome to your workspace, ${newSettings.operatorName}!`)
        }}
      />
    )
  }

  // 2. OPERATOR LOCK GATE
  if (authRequired && !isAuthenticated) {
    return (
      <OperatorGate
        operatorName={currentSettings.operatorName}
        onAuthenticated={() => {
          setIsAuthenticated(true)
          loadData()
        }}
      />
    )
  }

  return (
    <div className="app-shell">
      <Sidebar
        operatorName={currentSettings.operatorName}
        activeView={activeView}
        clientCount={contacts.length}
        dealCount={deals.length}
        onNavigate={setActiveView}
      />

      {/* MAIN CONTENT AREA */}
      <main className="main-content">
        <Topbar
          operatorName={currentSettings.operatorName}
          activeView={activeView}
          openedDealTitle={activeView === 'Deal' ? openedDeal?.title : undefined}
          dealReturnView={dealReturnView}
          searchKey={bindingLabel(shortcuts.palette, modKey)}
          onBack={closeDeal}
          onSearch={() => setIsPaletteOpen(true)}
        />

        {/* VIEW CONTAINER */}
        <div className="content-wrap">
          {activeView === 'Deal' && openedDeal ? (
            /* DEAL VIEW: one deal, CRM info + PM progress */
            <DealDetail
              deal={openedDeal}
              settings={currentSettings}
              onBack={closeDeal}
              onEdit={(deal) => {
                setEditingDeal(deal)
                setIsNewDealOpen(true)
              }}
              onOpenNotes={openDealNotes}
              onMoveStage={handleMoveDealStage}
              onChecklistChange={handleChecklistChange}
            />
          ) : activeView === 'Deals' ? (
            /* DEALS VIEW (list) */
            <DealsView
              deals={deals}
              settings={currentSettings}
              onNewDeal={() => setIsNewDealOpen(true)}
              onOpenDeal={openDeal}
              onEditDeal={(deal) => {
                setEditingDeal(deal)
                setIsNewDealOpen(true)
              }}
              onMoveDealStage={handleMoveDealStage}
              onDeleteDeal={handleDeleteDeal}
              onOpenNotes={openDealNotes}
            />
          ) : activeView === 'Clients' ? (
            /* CLIENTS VIEW */
            <ClientsView
              contacts={contacts}
              openDeals={openDeals}
              deals={deals}
              pipelineAmount={pipelineAmount(openDeals)}
              settings={currentSettings}
              search={contactSearch}
              onSearchChange={setContactSearch}
              onAddClient={() => setIsNewContactOpen(true)}
              onPreviewClient={setPreviewContact}
              onEditClient={(contact) => {
                setEditingContact(contact)
                setIsNewContactOpen(true)
              }}
              onCreateDeal={(contact) => {
                setPrefilledClient(contact.name)
                setIsNewDealOpen(true)
              }}
              onDeleteClient={handleDeleteContact}
            />
          ) : activeView === 'Settings' ? (
            /* SETTINGS VIEW */
            <SettingsView
              settings={currentSettings}
              authRequired={authRequired}
              deals={deals}
              contacts={contacts}
              followUps={followUps}
              addToast={addToast}
              onLock={handleLockWorkspace}
              onEditSettings={(tab) => {
                setSettingsModalInitialTab(tab)
                setIsEditSettingsOpen(true)
              }}
              onRestored={loadData}
            />

          ) : (
            /* HOME VIEW: Today */
            <HomeView
              greeting={greeting}
              deals={deals}
              followUps={followUps}
              completedFollowUps={completedFollowUps}
              onOpenDeal={openDeal}
              onToggleFollowUp={toggleFollowUp}
              onEditFollowUp={setEditingFollowUp}
              onDeleteFollowUp={handleDeleteFollowUp}
              onNewDeal={() => setIsNewDealOpen(true)}
              onShowDeals={() => setActiveView('Deals')}
            />
          )}
        </div>
      </main>

      {process.env.NODE_ENV !== 'production' && <DataToggle />}

      {/* COMMAND PALETTE */}
      <CommandPalette
        isOpen={isPaletteOpen}
        onClose={() => setIsPaletteOpen(false)}
        onSelectAction={handlePaletteAction}
        deals={deals}
        contacts={contacts}
        onUpdateDeal={handleUpdateDeal}
      />

      <NotesModal
        deal={deals.find((d) => d.id === notesDealId) ?? null}
        onClose={() => setNotesDealId(null)}
        onSave={handleUpdateDeal}
      />

      {/* SHORTCUTS CHEATSHEET MODAL (?) */}
      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {/* QUICK ADD / EDIT DEAL MODAL (N) */}
      <NewDealModal
        isOpen={isNewDealOpen}
        onClose={() => {
          setIsNewDealOpen(false)
          setEditingDeal(null)
          setPrefilledClient(undefined)
        }}
        onAddDeal={handleAddDeal}
        clients={contacts}
        initialClientName={prefilledClient}
        dealToEdit={editingDeal}
        onUpdateDeal={handleUpdateDeal}
        settings={currentSettings}
      />

      <ContactPreviewModal
        contact={previewContact}
        work={previewContact ? currentWork(deals, previewContact.id) : []}
        onClose={() => setPreviewContact(null)}
        onOpenDeal={(deal) => {
          setPreviewContact(null)
          openDeal(deal)
        }}
      />

      {/* QUICK ADD / EDIT CONTACT MODAL (C) */}
      <NewContactModal
        isOpen={isNewContactOpen}
        onClose={() => {
          setIsNewContactOpen(false)
          setEditingContact(null)
        }}
        onAddContact={handleAddContact}
        contactToEdit={editingContact}
        onUpdateContact={handleUpdateContact}
      />

      {/* EDIT FOLLOW-UP MODAL */}
      <EditFollowUpModal
        isOpen={!!editingFollowUp}
        onClose={() => setEditingFollowUp(null)}
        followUp={editingFollowUp}
        onUpdateFollowUp={handleUpdateFollowUp}
      />

      {/* EDIT SETTINGS & PREFERENCES MODAL */}
      <EditSettingsModal
        isOpen={isEditSettingsOpen}
        onClose={() => {
          setIsEditSettingsOpen(false)
        }}
        currentSettings={currentSettings}
        onSettingsUpdated={(updated) => {
          setCurrentSettings(updated)
          addToast('Preferences saved successfully')
        }}
        initialTab={settingsModalInitialTab}
        onToast={addToast}
      />

      {/* FLOATING TOAST HUD */}
      <ToastHUD toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
