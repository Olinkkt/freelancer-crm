import { useState } from 'react'

/** The fields of `after` that differ from `before`, so a form saves only what was edited */
export function changedFields<T extends object>(before: Partial<T>, after: T): Partial<T> {
  const changed: Partial<T> = {}
  for (const key of Object.keys(after) as (keyof T)[]) {
    if ((after[key] ?? '') !== (before[key] ?? '')) changed[key] = after[key]
  }
  return changed
}

/**
 * Saving from a modal form: it closes only once the save worked, and shows the error
 * otherwise, so nothing typed is lost. `fields` is everything the form holds; closing
 * after an edit asks first.
 */
export function useFormSave(fields: unknown, onClose: () => void) {
  const current = JSON.stringify(fields)
  const [initial] = useState(current)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /** `save` resolves to what went wrong, or null */
  const submit = async (save: () => Promise<string | null>) => {
    if (saving) return
    setSaving(true)
    setError(null)
    const problem = await save()
    setSaving(false)
    if (problem) setError(problem)
    else onClose()
  }

  const close = () => {
    if (saving) return
    if (current === initial || window.confirm('Discard your changes?')) onClose()
  }

  return { saving, error, setError, submit, close }
}
