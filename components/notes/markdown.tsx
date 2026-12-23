import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/** Flip `- [ ]` / `- [x]` on one (1-based) line of the markdown source. */
export function toggleTaskLine(source: string, line: number): string {
  const lines = source.split('\n')
  const text = lines[line - 1]
  if (text === undefined) return source
  lines[line - 1] = text.replace(/\[( |x|X)\]/, (_, c: string) => (c === ' ' ? '[x]' : '[ ]'))
  return lines.join('\n')
}

interface HastNode {
  type: string
  value?: string
  tagName?: string
  properties?: Record<string, unknown>
  position?: { start: { line: number } }
  children?: HastNode[]
}

/** The text of a list item without the lists nested in it */
const itemText = (node: HastNode): string =>
  node.value ?? (node.children ?? []).filter((c) => c.tagName !== 'ul' && c.tagName !== 'ol').map(itemText).join('')

/** Task checkboxes come without a source position or a name, so note the line and text of the list item they sit in */
function rehypeTaskLines() {
  const walk = (node: HastNode, item?: HastNode) => {
    if (node.tagName === 'li') item = node
    if (node.tagName === 'input' && item) {
      node.properties = { ...node.properties, dataLine: item.position?.start.line, dataLabel: itemText(item).trim() }
    }
    node.children?.forEach((child) => walk(child, item))
  }
  return (tree: HastNode) => walk(tree)
}

/** Rendered markdown. With `onChange`, ticking a task checkbox edits the source. */
export function Markdown({ source, onChange }: { source: string; onChange?: (next: string) => void }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeTaskLines]}
      components={{
        a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />,
        input: ({ node, checked }) => {
          const line = Number(node?.properties.dataLine)
          return (
            <input
              type="checkbox"
              aria-label={String(node?.properties.dataLabel || 'Task')}
              checked={!!checked}
              disabled={!onChange || !line}
              onChange={() => onChange?.(toggleTaskLine(source, line))}
            />
          )
        },
      }}
    >
      {source}
    </ReactMarkdown>
  )
}
