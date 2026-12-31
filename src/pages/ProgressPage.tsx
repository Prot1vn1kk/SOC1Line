import { useRef, useState } from 'react'
import { allLessons } from '../engine/content'
import { emptyProgress, type Progress } from '../engine/progress'
import { chatReport, exportFile, parseProgress } from '../storage/transfer'
import { useProgress } from '../storage/store'
import { replaceProgress, useSync } from '../storage/sync'
import { ModuleSkills } from '../ui/ModuleSkills'
import { CourseStrip } from '../ui/CourseStrip'
import { StreakPanel } from '../ui/StreakPanel'
import { AccountCard } from '../ui/AccountCard'
import { Guard } from '../ui/Guard'
import { InstallSection } from '../ui/Install'
import { WeakSpots } from '../ui/WeakSpots'

export function ProgressPage() {
  const p = useProgress()
  /** Ответ на действие показываем под той кнопкой, которую нажали. */
  const [message, setMessage] = useState<{ at: 'chat' | 'file' | 'wipe'; text: string } | null>(null)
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
      setMessage({ at: 'chat', text: 'Прогресс скопирован. Вставьте его в чат с Claude.' })
    } catch {
      setManual(true)
      setMessage({ at: 'chat', text: 'Браузер не дал скопировать. Выделите текст ниже и скопируйте вручную.' })
    }
  }

  async function load(chosen: File | undefined) {
    if (!chosen) return
    try {
      setMessage(null)
      setAsking(parseProgress(await chosen.text()))
    } catch (e) {
      setMessage({ at: 'file', text: (e as Error).message })
    } finally {
      if (file.current) file.current.value = ''
    }
  }

  const note = (at: 'chat' | 'file' | 'wipe') => (
    <p role="status" className="status">
      {message?.at === at && message.text}
    </p>
  )

  return (
    <>
      <h1>Прогресс</h1>
      <CourseStrip progress={p} />
      <p className="strip-note">
        Пройдено уроков: {done} из {allLessons.length}. Каждая отметка — урок: чем выше, тем лучше оценка. Красным отмечены оценки 0–2, янтарным — следующий урок.
      </p>

      <StreakPanel progress={p} />
      <WeakSpots progress={p} />
      <ModuleSkills progress={p} />

      <h2>Настройки</h2>
      <div className="settings">
        <AccountCard />
        <InstallSection />
        <section>
          <h3>Проверка с Claude</h3>
          <p>Кнопка копирует оценки и слабые темы. Вставьте текст в чат, и Claude проверит вас устно.</p>
          <div className="buttons">
            <button className="second" onClick={copy}>
              Скопировать прогресс для чата
            </button>
          </div>
          {note('chat')}
          {manual && <textarea readOnly rows={10} value={report} onFocus={(e) => e.target.select()} aria-label="Прогресс" />}
        </section>
        <section>
          <h3>Копия в файле</h3>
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
                setMessage({ at: 'file', text: 'Прогресс загружен из файла.' })
              }}
            />
          )}
          {note('file')}
        </section>
        <section>
          <h3>Начать с нуля</h3>
          <p>Удалит все ответы, оценки и серию{guest ? '' : ', в аккаунте тоже'}. Отменить нельзя.</p>
          {asking === 'wipe' ? (
            <Guard
              question="Удалить весь прогресс? Отменить это нельзя."
              action="Удалить навсегда"
              onCancel={() => setAsking(null)}
              onDone={() => {
                replaceProgress(emptyProgress())
                setAsking(null)
                setMessage({ at: 'wipe', text: 'Прогресс удалён.' })
              }}
            />
          ) : (
            <button
              className="danger"
              onClick={() => {
                setMessage(null)
                setAsking('wipe')
              }}
            >
              Удалить прогресс
            </button>
          )}
          {note('wipe')}
        </section>
      </div>
    </>
  )
}
