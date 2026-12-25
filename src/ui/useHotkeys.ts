import { useEffect } from 'react'

/** Карточка считается видимой, когда на экране и вопрос, и начало вариантов. */
function inView(el: Element) {
  const r = el.getBoundingClientRect()
  return r.top >= -40 && r.top < innerHeight * 0.6
}

/** 1–5 — ответить на ближайший открытый вопрос, Enter — перейти дальше. */
export function useHotkeys() {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
      const focused = document.activeElement
      if (focused?.closest('input, textarea, select')) return

      const card = document.querySelector('.question[data-open="true"]')
      if (/^[1-5]$/.test(e.key) && card) {
        // Вопрос за краем экрана сначала показываем, чтобы не ответить вслепую.
        if (!inView(card)) card.scrollIntoView({ block: 'start' })
        else card.querySelectorAll<HTMLButtonElement>('.option')[Number(e.key) - 1]?.click()
        return
      }
      if (e.key === 'Enter') {
        // На кнопках и ссылках Enter работает сам. Исключение — уже выбранный вариант.
        if (focused?.closest('button, a, summary') && !focused.matches('.option[aria-pressed="true"]')) return
        const next = document.querySelector<HTMLButtonElement>('[data-next]')
        if (!next) return
        e.preventDefault()
        if (!next.disabled) next.click()
        else card?.scrollIntoView({ block: 'start' })
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])
}
