import { useRef, useState } from 'react'
import { allLessons } from '../engine/content'
import { emptyProgress, type Progress } from '../engine/progress'
import { chatReport, exportFile, parseProgress } from '../storage/transfer'
import { useProgress } from '../storage/store'
import { replaceProgress, useSync } from '../storage/sync'
import { ModuleSkills } from '../ui/ModuleSkills'
import { StreakPanel } from '../ui/StreakPanel'
import { AccountCard } from '../ui/AccountCard'
import { Guard } from '../ui/Guard'
import { InstallSection } from '../ui/Install'
import { WeakSpots } from '../ui/WeakSpots'

export function ProgressPage() {
  const p = useProgress()
  const [message, setMessage] = useState('')
  const [manual, setManual] = useState(false)
  const guest = useSync().status === 'off'
  /** Что ждёт подтверждения: прогресс из файла или удаление. */
  const [asking, setAsking] = useState<Progress | 'wipe' | null>(null)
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
      setMessage('')
      setAsking(parseProgress(await chosen.text()))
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
      <WeakSpots progress={p} />
      <ModuleSkills progress={p} />
      </section>
      <section>
      <AccountCard />
      <InstallSection />

      <h2>Проверка с Claude</h2>
      <p>Кнопка копирует оценки и слабые темы. Вставьте текст в чат, и Claude проверит вас устно.</p>
      <div className="buttons">
        <button onClick={copy}>Скопировать прогресс для чата</button>
      </div>
      {manual && <textarea readOnly rows={10} value={report} onFocus={(e) => e.target.select()} aria-label="Прогресс" />}

      <h2>Копия в файле</h2>
      <p>Запасной способ перенести прогресс без аккаунта: сохраните файл здесь и загрузите его на другом устройстве.</p>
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
      {asking && asking !== 'wipe' && (
        <Guard
          question={`Заменить прогресс данными из файла? Текущий прогресс будет удалён${guest ? '' : ', в аккаунте тоже'}.`}
          action="Заменить"
          onCancel={() => setAsking(null)}
          onDone={() => {
            replaceProgress(asking)
            setAsking(null)
            setMessage('Прогресс загружен из файла.')
          }}
        />
      )}
      <p role="status" className="status">
        {message}
      </p>

      <h2>Начать с нуля</h2>
      <p>Удалит все ответы, оценки и серию{guest ? '' : ', в аккаунте тоже'}. Отменить нельзя.</p>
      {asking === 'wipe' ? (
        <Guard
          question="Удалить весь прогресс? Отменить это нельзя."
          action="Удалить навсегда"
          onCancel={() => setAsking(null)}
          onDone={() => {
            replaceProgress(emptyProgress())
            setAsking(null)
            setMessage('Прогресс удалён.')
          }}
        />
      ) : (
        <button
          className="danger"
          onClick={() => {
            setMessage('')
            setAsking('wipe')
          }}
        >
          Удалить прогресс
        </button>
      )}
      </section>
      </div>
    </>
  )
}
