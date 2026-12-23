/** Lines [start, end) of the base text were replaced with `lines` */
interface Edit {
  start: number
  end: number
  lines: string[]
}

/** Above this many line pairs, comparing gets slow and the changed part counts as one edit */
const MAX_PAIRS = 4_000_000

/** What changed between two texts, line by line */
function editsBetween(base: string[], text: string[]): Edit[] {
  let head = 0
  while (head < base.length && head < text.length && base[head] === text[head]) head++
  let tail = 0
  while (
    tail < base.length - head &&
    tail < text.length - head &&
    base[base.length - 1 - tail] === text[text.length - 1 - tail]
  ) tail++

  const a = base.slice(head, base.length - tail)
  const b = text.slice(head, text.length - tail)
  const edits: Edit[] = []
  const add = (start: number, end: number, lines: string[]) => {
    if (start === end && lines.length === 0) return
    if (end - start === lines.length) {
      // Line for line: separate edits, so ticking two neighbouring checkboxes is no conflict
      lines.forEach((line, i) => edits.push({ start: head + start + i, end: head + start + i + 1, lines: [line] }))
    } else {
      edits.push({ start: head + start, end: head + end, lines })
    }
  }

  if (a.length * b.length > MAX_PAIRS) {
    edits.push({ start: head, end: head + a.length, lines: b })
    return edits
  }

  // Longest common subsequence: common[i][j] = lines shared by a[i…] and b[j…]
  const common = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1])
    }
  }
  let i = 0
  let j = 0
  let from = { i: 0, j: 0 }
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      add(from.i, i, b.slice(from.j, j))
      i++
      j++
      from = { i, j }
    } else if (common[i + 1][j] >= common[i][j + 1]) i++
    else j++
  }
  add(from.i, a.length, b.slice(from.j))
  return edits
}

/** Two edits that can't both be applied: they replace the same line or insert at the same place */
const collide = (a: Edit, b: Edit) =>
  (a.start < b.end && b.start < a.end) || (a.start === b.start && a.end === b.end)

const isListItem = (line: string) => /^\s*([-*+]|\d+[.)])\s/.test(line)

/** Whether `text` has every line of `lines`, in the same order */
function hasLines(text: string[], lines: string[]): boolean {
  let found = 0
  for (const line of text) if (line === lines[found]) found++
  return found === lines.length
}

/** `lines` with the other side's lines below them, as a paragraph of their own unless they continue a list */
function append(lines: string[], other: string[]): string[] {
  if (other.every((line) => !line.trim())) return lines
  const needsGap = lines.length > 0 && lines[lines.length - 1].trim() && other[0].trim() && !isListItem(other[0])
  return [...lines, ...(needsGap ? [''] : []), ...other]
}

/** Lines [start, end) of the base text with these edits applied */
function applyEdits(base: string[], start: number, end: number, edits: Edit[]): string[] {
  const result: string[] = []
  let at = start
  for (const edit of edits) {
    result.push(...base.slice(at, edit.start), ...edit.lines)
    at = edit.end
  }
  return [...result, ...base.slice(at, end)]
}

/**
 * Notes can change in two places at once: you type while an agent adds a paragraph.
 * `base` is the text both started from. Edits of different lines are both applied; where
 * both changed the same line, yours stays and the other version goes below it, whole.
 * A line someone wrote is never dropped or cut.
 */
export function mergeNotes(base: string, mine: string, theirs: string): string {
  if (theirs === base || theirs === mine) return mine
  if (mine === base) return theirs

  const lines = base.split('\n')
  const edits = [
    ...editsBetween(lines, mine.split('\n')).map((edit) => ({ ...edit, isMine: true })),
    ...editsBetween(lines, theirs.split('\n')).map((edit) => ({ ...edit, isMine: false })),
  ].sort((a, b) => a.start - b.start || a.end - b.end)

  const merged: string[] = []
  let at = 0
  for (let i = 0; i < edits.length; ) {
    // Edits that collide, directly or through one between them, are settled together
    const group = [edits[i++]]
    while (i < edits.length && group.some((edit) => edit.isMine !== edits[i].isMine && collide(edit, edits[i]))) {
      group.push(edits[i++])
    }
    const start = group[0].start
    const end = Math.max(...group.map((edit) => edit.end))
    merged.push(...lines.slice(at, start))

    const myEdits = group.filter((edit) => edit.isMine)
    const theirEdits = group.filter((edit) => !edit.isMine)
    const myLines = applyEdits(lines, start, end, myEdits)
    const theirLines = applyEdits(lines, start, end, theirEdits)
    if (myEdits.length === 0) merged.push(...theirLines)
    else if (theirEdits.length === 0 || hasLines(myLines, theirLines)) merged.push(...myLines)
    // They already have my text, for example because the same save arrived twice
    else if (hasLines(theirLines, myLines)) merged.push(...theirLines)
    else merged.push(...theirEdits.reduce((result, edit) => append(result, edit.lines), myLines))
    at = end
  }
  return [...merged, ...lines.slice(at)].join('\n')
}
