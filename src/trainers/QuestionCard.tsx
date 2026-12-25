import type { Question } from '../engine/schema'
import { shuffled } from '../engine/shuffle'
import { sentence, Verdict } from '../ui/bits'

interface Props {
  question: Question
  /** Меняется при новом прохождении, чтобы варианты вставали в другом порядке. */
  seed: string
  picked: number | undefined
  onPick: (option: number) => void
  /** false — ответ принят, но разбор ещё скрыт (итоговый тест). */
  reveal: boolean
  label?: string
}

export function QuestionCard({ question, seed, picked, onPick, reveal, label }: Props) {
  const order = shuffled(question.options.length, `${question.id}:${seed}`)
  const answered = picked !== undefined
  const shown = answered && reveal
  const right = question.options[question.answer]!
  return (
    <section className="card question" data-open={!shown} aria-label={label ?? 'Вопрос'}>
      {label && <p className="label">{label}</p>}
      {question.situation && <p className={question.situation.includes('\n') ? 'situation code' : 'situation'}>{question.situation}</p>}
      <h3>{question.question}</h3>
      <div className="options">
        {order.map((i, place) => {
          const option = question.options[i]!
          const state = !shown
            ? picked === i
              ? 'picked'
              : ''
            : i === question.answer
              ? 'right'
              : picked === i
                ? 'wrong'
                : 'rest'
          return (
            <div key={i}>
              <button
                className={`option ${state}`}
                aria-pressed={picked === i}
                disabled={shown}
                onClick={() => onPick(i)}
              >
                <kbd aria-hidden="true">{place + 1}</kbd>
                <span>{option.text}</span>
              </button>
              {shown && state === 'rest' && <p className="why">{sentence(option.why)}</p>}
            </div>
          )
        })}
      </div>
      <div aria-live="polite">
        {shown &&
          (picked === question.answer ? (
            <Verdict ok>{sentence(right.why)}</Verdict>
          ) : (
            <>
              <Verdict ok={false}>{sentence(question.options[picked]!.why)}</Verdict>
              <p className="right-answer">
                <b>Верный ответ:</b> {sentence(right.text)} {sentence(right.why)}
              </p>
            </>
          ))}
      </div>
    </section>
  )
}
