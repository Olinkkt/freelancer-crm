/** Ids are readable and roughly in order of creation: "deal-1766480000000-k3x9qa" */
export const generateId = (prefix: string): string =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
