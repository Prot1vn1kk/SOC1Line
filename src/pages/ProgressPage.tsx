import { useRef, useState } from 'react'
import { allLessons, linuxSkill, modules, SHIFT_SKILL } from '../engine/content'
import { emptyProgress, skillScore, testPassed } from '../engine/progress'
import { chatReport, exportFile, parseProgress } from '../storage/transfer'
import { update, useProgress } from '../storage/store'
import { Score } from '../ui/bits'
import { StreakPanel } from '../ui/StreakPanel'
import { SyncCard } from '../ui/SyncCard'

export function ProgressPage() {
  const p = useProgress()
  const [message, setMessage] = useState('')
  const [manual, setManual] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const report = chatReport(p)
  const done = allLessons.filter((l) => p.lessons[l.key]?.done).length

  async function copy() {
    try {
      await navigator.clipboard.writeText(report)
      setManual(false)
      setMessage('Прогресс скопирован. Вставьте его в чат с Claude.')
    } catch {
      setManual(true)
      setMessage('Браузер не дал скопировать. Выделите текст ниже и скопируйте вручную.')
    }
  }

  async function load(chosen: File | undefined) {
    if (!chosen) return
    try {
      const next = parseProgress(await chosen.text())
      if (confirm('Заменить прогресс в этом браузере данными из файла? Текущий прогресс будет удалён.')) {
        update(() => next)
        setMessage('Прогресс загружен из файла.')
      }
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      if (file.current) file.current.value = ''
    }
  }

  return (
    <>
      <h1>Прогресс</h1>
      <p>
        Пройдено уроков: {done} из {allLessons.length}.
      </p>

      <StreakPanel progress={p} />

      <div className="halves">
      <section>
      <h2>Навыки SOC</h2>
      <ul className="skills">
        {allLessons.map((l) => (
          <li key={l.key}>
            <span>{l.skill}</span>
            <Score value={skillScore(p, l.key)} />
          </li>
        ))}
        <li>
          <span>Смена аналитика</span>
          <Score value={skillScore(p, SHIFT_SKILL)} />
        </li>
        {modules
          .filter((m) => m.lessons.length)
          .map((m) => {
            const t = p.tests[m.id]
            return (
              <li key={m.id}>
                <span>Тест модуля «{m.title}»</span>
                <span className="muted">
                  {t?.best == null
                    ? t?.skipped
                      ? 'пропущен'
                      : 'не сдавался'
                    : `${Math.round(t.best * 100)}%${testPassed(t) ? ', сдан' : ''}`}
                </span>
              </li>
            )
          })}
      </ul>

      <h2>Навыки Linux</h2>
      <ul className="skills">
        {allLessons.map((l) => (
          <li key={l.key}>
            <span>{l.linux.skill}</span>
            <Score value={skillScore(p, linuxSkill(l.key))} />
          </li>
        ))}
      </ul>
      </section>
      <section>
      <SyncCard />

      <h2>Проверка с Claude</h2>
      <p>Кнопка копирует оценки и слабые темы. Вставьте текст в чат, и Claude проверит вас устно.</p>
      <div className="buttons">
        <button onClick={copy}>Скопировать прогресс для чата</button>
      </div>
      {manual && <textarea readOnly rows={10} value={report} onFocus={(e) => e.target.select()} aria-label="Прогресс" />}

      <h2>Копия в файле</h2>
      <p>Запасной способ перенести прогресс без GitHub: сохраните файл здесь и загрузите его на другом устройстве.</p>
      <div className="buttons">
        <button className="second" onClick={() => exportFile(p)}>
          Сохранить в файл
        </button>
        <button className="second" onClick={() => file.current?.click()}>
          Загрузить из файла
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => void load(e.target.files?.[0])}
        />
      </div>
      <p role="status" className="status">
        {message}
      </p>

      <h2>Начать с нуля</h2>
      <p>Удалит все ответы, оценки и серию. Если подключён GitHub, удалит и там. Отменить нельзя.</p>
      <button
        className="danger"
        onClick={() => {
          if (confirm('Удалить весь прогресс, в том числе на GitHub, если он подключён? Отменить это нельзя.')) {
            update(emptyProgress)
            setMessage('Прогресс удалён.')
          }
        }}
      >
        Удалить прогресс
      </button>
      </section>
      </div>
    </>
  )
}
