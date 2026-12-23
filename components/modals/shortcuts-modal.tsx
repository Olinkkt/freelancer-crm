'use client'

import { Keyboard } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { getShortcutGroups } from '@/lib/shortcuts'
import { useModKey } from '@/lib/use-mod-key'
import { useShortcuts } from '@/lib/use-shortcuts'

export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  const modKey = useModKey()
  const bindings = useShortcuts()

  return (
    <Modal
      title="Keyboard shortcuts"
      subtitle="Change them in Settings → Shortcuts"
      icon={<Keyboard size={17} className="text-[#266df0] shrink-0" />}
      size="2xl"
      onClose={onClose}
    >
      <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6 overflow-y-auto">
        {getShortcutGroups(bindings, modKey).map((section) => (
          <section key={section.title} className="space-y-2">
            <h3 className="pb-1 border-b border-[#f0f1f3] text-[11px] font-bold uppercase tracking-wider text-slate-600">
              {section.title}
            </h3>
            {section.items.map((item) => (
              <div key={item.label} className="flex items-center justify-between gap-2 py-1.5 px-2 text-[12px]">
                <span className="text-[#33383f] font-medium">{item.label}</span>
                <span className="flex items-center gap-1 shrink-0">
                  {item.keys.map((key, i) => (
                    <kbd
                      key={i}
                      className="px-1.5 py-0.5 min-w-[20px] text-center text-[11px] font-mono font-medium text-[#505967] bg-[#f4f5f6] border border-[#dce0e8] rounded-[5px]"
                    >
                      {key}
                    </kbd>
                  ))}
                </span>
              </div>
            ))}
          </section>
        ))}
      </div>
    </Modal>
  )
}
