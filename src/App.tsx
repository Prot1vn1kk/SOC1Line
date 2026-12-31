import { lazy, Suspense, useEffect } from 'react'
import { HashRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router'
import { dueReviews, localDay } from './engine/progress'
import { AccountPage } from './pages/AccountPage'
import { CommandsPage } from './pages/CommandsPage'
import { HomePage } from './pages/HomePage'
import { LessonPage } from './pages/LessonPage'
import { ProgressPage } from './pages/ProgressPage'
import { ReviewPage } from './pages/ReviewPage'
import { TestPage } from './pages/TestPage'
import { useProgress, useStorageProblem } from './storage/store'
import { startSync, useSync } from './storage/sync'
import { Sidebar } from './ui/Sidebar'
import { Loading } from './ui/bits'
import { useHotkeys } from './ui/useHotkeys'

// Игра и собеседование грузятся отдельно, чтобы уроки открывались быстрее.
const ShiftPage = lazy(() => import('./pages/ShiftPage').then((m) => ({ default: m.ShiftPage })))
const InterviewPage = lazy(() => import('./pages/InterviewPage').then((m) => ({ default: m.InterviewPage })))

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    // Фигурные скобки нужны: новые браузеры возвращают из scrollTo Promise, а React ждёт функцию очистки.
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

function SyncWarning() {
  const sync = useSync()
  if (sync.status !== 'error' || !sync.fatal) return null
  return (
    <p className="banner" role="alert">
      Прогресс не сохраняется в аккаунт. {sync.message} <Link to="/account">Открыть вход</Link>
    </p>
  )
}

function StorageWarning() {
  const problem = useStorageProblem()
  if (!problem) return null
  return (
    <p className="banner" role="alert">
      {problem === 'blocked'
        ? 'Браузер не даёт сохранять данные: после закрытия вкладки прогресс пропадёт. Выйдите из режима инкогнито или разрешите сайту хранить данные.'
        : 'Сохранённый прогресс повреждён, поэтому курс начат заново. Если есть файл экспорта, загрузите его на вкладке «Прогресс».'}
    </p>
  )
}

export function App() {
  useHotkeys()
  const guest = useSync().status === 'off'
  useEffect(startSync, [])
  const due = dueReviews(useProgress(), localDay()).length
  return (
    <HashRouter>
      <ScrollToTop />
      <Sidebar />
      <header className="top">
        <Link to="/" className="brand">
          SOC<b>1</b>Line
        </Link>
        <Link to="/account" className="enter">
          {guest ? 'Войти' : 'Аккаунт'}
        </Link>
        <nav className="tabs" aria-label="Разделы">
          <NavLink to="/" end>
            Уроки
          </NavLink>
          <NavLink to="/review">
            Повторение
            {due > 0 && (
              <span className="count" aria-label={`ждут повторения: ${due}`}>
                {due}
              </span>
            )}
          </NavLink>
          <NavLink to="/commands">Команды</NavLink>
          <NavLink to="/progress">Прогресс</NavLink>
        </nav>
      </header>
      <main>
        <StorageWarning />
        <SyncWarning />
        <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/lesson/:module/:lesson" element={<LessonPage />} />
          <Route path="/test/:module" element={<TestPage />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="/shift" element={<ShiftPage />} />
          <Route path="/shift/:id" element={<ShiftPage />} />
          <Route path="/interview" element={<InterviewPage />} />
          <Route path="/commands" element={<CommandsPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route
            path="*"
            element={
              <>
                <h1>Такой страницы нет</h1>
                <Link className="button" to="/">
                  К списку уроков
                </Link>
              </>
            }
          />
        </Routes>
        </Suspense>
      </main>
    </HashRouter>
  )
}
