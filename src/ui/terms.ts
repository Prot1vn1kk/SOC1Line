import type { Element, ElementContent, Root } from 'hast'
import { findTerms, glossary } from '../engine/glossary'

/** Здесь слова не трогаем: код, схемы, ссылки, заголовки. */
const SKIP = new Set(['code', 'pre', 'a', 'h1', 'h2', 'h3', 'th'])

/** Делает первое упоминание каждого термина нажимаемым. Термины самого урока не трогает: их объясняет текст. */
export function markTerms(lesson: string) {
  return () => (tree: Root) => {
    const seen = new Set(glossary.filter((t) => t.lesson === lesson).map((t) => t.id))
    const walk = (node: Root | Element) => {
      node.children = node.children.flatMap((child): ElementContent[] => {
        if (child.type === 'element') {
          if (!SKIP.has(child.tagName)) walk(child)
          return [child]
        }
        if (child.type !== 'text') return child.type === 'comment' ? [child] : []
        const out: ElementContent[] = []
        let from = 0
        for (const hit of findTerms(child.value, seen)) {
          out.push({ type: 'text', value: child.value.slice(from, hit.at) })
          out.push({
            type: 'element',
            tagName: 'button',
            properties: { dataTerm: hit.id },
            children: [{ type: 'text', value: hit.text }],
          })
          from = hit.at + hit.text.length
        }
        out.push({ type: 'text', value: child.value.slice(from) })
        return out
      })
    }
    walk(tree)
  }
}
