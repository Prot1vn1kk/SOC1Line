import { useMemo } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { TermButton } from './TermButton'
import { markTerms } from './terms'

/** Схема из блока ```flow: одна строка — один шаг, «Название | пояснение». */
function Flow({ source }: { source: string }) {
  return (
    <ol className={`flow ${source.trim().split('\n').length <= 4 ? 'wide' : ''}`}>
      {source
        .trim()
        .split('\n')
        .map((line, i) => {
          const [name, ...rest] = line.split('|')
          return (
            <li key={i}>
              <b>{name?.trim()}</b>
              {rest.length > 0 && <span>{rest.join('|').trim()}</span>}
            </li>
          )
        })}
    </ol>
  )
}

/** Содержание урока сбоку от текста. Видно только на широком экране. */
export function TextContents({ text }: { text: string }) {
  const titles = [...text.matchAll(/^## (.+)$/gm)].map((m) => m[1]!)
  return (
    <nav className="contents" aria-label="Содержание урока">
      <p className="label">В этом уроке</p>
      {titles.map((title, i) => (
        <button
          key={title}
          className="link"
          onClick={() => document.querySelectorAll('.prose h2')[i]?.scrollIntoView({ block: 'start' })}
        >
          {title}
        </button>
      ))}
    </nav>
  )
}

/** Текст урока. lesson — его ключ: термины, которые этот урок объясняет сам, не подчёркиваются. */
export function LessonText({ children, lesson }: { children: string; lesson: string }) {
  const plugins = useMemo(() => [markTerms(lesson)], [lesson])
  return (
    <div className="prose">
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={plugins}
        components={{
          pre: ({ node, children }) => {
            const code = node?.children[0]
            if (code?.type === 'element' && String(code.properties.className).includes('language-flow')) {
              const text = code.children[0]
              return <Flow source={text?.type === 'text' ? text.value : ''} />
            }
            return <pre tabIndex={0}>{children}</pre>
          },
          button: ({ node, children }) => <TermButton id={String(node?.properties.dataTerm)}>{children}</TermButton>,
          a: ({ href, children }) =>
            href?.startsWith('#') ? (
              <a href={href}>{children}</a>
            ) : (
              <a href={href} target="_blank" rel="noreferrer">
                {children}
              </a>
            ),
          table: ({ children }) => (
            <div className="scroll" tabIndex={0}>
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {children}
      </Markdown>
    </div>
  )
}
