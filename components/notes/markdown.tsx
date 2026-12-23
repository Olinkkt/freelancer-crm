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
  tagName?: string
  properties?: Record<string, unknown>
  position?: { start: { line: number } }
  children?: HastNode[]
}

/** Task checkboxes come without a source position, so note the line of the list item they sit in */
function rehypeTaskLines() {
  const walk = (node: HastNode, line?: number) => {
    if (node.tagName === 'li') line = node.position?.start.line
    if (node.tagName === 'input' && line) node.properties = { ...node.properties, dataLine: line }
    node.children?.forEach((child) => walk(child, line))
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
