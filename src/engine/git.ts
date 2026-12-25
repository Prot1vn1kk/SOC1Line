import type { Shell } from './shell'
import { sha256 } from './sha256'
import { ShellError } from './shellError'

/** Имитация git: история, индекс и удалённый репозиторий живут в памяти страницы. */
interface Commit {
  parent: string | null
  message: string
  author: string
  tree: Record<string, string>
}
export interface Repo {
  branch: string
  heads: Record<string, string>
  commits: Record<string, Commit>
  index: Record<string, string>
  remotes: Record<string, string>
  /** Что уже отправлено: «origin/main» → коммит. */
  pushed: Record<string, string>
}

type Result = { shell: Shell; out: string }
const DATE = 'Fri Dec 25 12:00:00 2026 +0300'
const names = (o: object) => Object.keys(o).sort()
const files = (n: number) => `${n} file${n === 1 ? '' : 's'} changed`

function rootOf(shell: Shell): string {
  for (let dir = shell.cwd; ; dir = dir.slice(0, dir.lastIndexOf('/')) || '/') {
    if (shell.repos?.[dir]) return dir
    if (dir === '/') throw new ShellError('fatal: not a git repository (or any of the parent directories): .git', 'В этой папке нет репозитория. Перейдите в него через cd или создайте: git init')
  }
}

const mask = (rule: string) => new RegExp(`(^|/)${rule.replace(/\/$/, '').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}(/|$)`)

function work(shell: Shell, root: string) {
  const all: Record<string, string> = {}
  for (const [path, n] of Object.entries(shell.nodes)) {
    if (n.dir || !path.startsWith(`${root}/`)) continue
    const rel = path.slice(root.length + 1)
    if (!rel.startsWith('.git/')) all[rel] = n.text
  }
  const rules = (all['.gitignore'] ?? '').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map(mask)
  return { all, ignored: (f: string) => rules.some((r) => r.test(f)) }
}

const headTree = (r: Repo) => r.commits[r.heads[r.branch] ?? '']?.tree ?? {}

function changes(from: Record<string, string>, to: Record<string, string>) {
  return names({ ...from, ...to })
    .filter((f) => from[f] !== to[f])
    .map((f) => ({ file: f, kind: !(f in from) ? 'new file' : !(f in to) ? 'deleted' : 'modified' }))
}

function patch(from: Record<string, string>, to: Record<string, string>): string {
  return changes(from, to)
    .map(({ file, kind }) => {
      const [a, b] = [from[file], to[file]].map((t) => (t === undefined || t === '' ? [] : t.split('\n')))
      let start = 0
      while (start < a!.length && start < b!.length && a![start] === b![start]) start++
      let end = 0
      while (end < a!.length - start && end < b!.length - start && a!.at(-1 - end) === b!.at(-1 - end)) end++
      const ctx = Math.max(0, start - 3)
      return [
        `diff --git a/${file} b/${file}`,
        ...(kind === 'new file' ? ['new file mode 100644'] : kind === 'deleted' ? ['deleted file mode 100644'] : []),
        `--- ${kind === 'new file' ? '/dev/null' : `a/${file}`}`,
        `+++ ${kind === 'deleted' ? '/dev/null' : `b/${file}`}`,
        `@@ -${a!.length ? ctx + 1 : 0},${a!.length - end - ctx} +${b!.length ? ctx + 1 : 0},${b!.length - end - ctx} @@`,
        ...a!.slice(ctx, start).map((l) => ` ${l}`),
        ...a!.slice(start, a!.length - end).map((l) => `-${l}`),
        ...b!.slice(start, b!.length - end).map((l) => `+${l}`),
      ].join('\n')
    })
    .join('\n')
}

function history(r: Repo, from = r.heads[r.branch]) {
  const list: [string, Commit][] = []
  for (let id: string | null | undefined = from; id; id = r.commits[id]!.parent) list.push([id, r.commits[id]!])
  return list
}

function checkout(shell: Shell, root: string, old: Record<string, string>, tree: Record<string, string>): Shell {
  const nodes = { ...shell.nodes }
  for (const f of Object.keys(old)) if (!(f in tree)) delete nodes[`${root}/${f}`]
  const me = shell.scenario.user
  for (const [f, text] of Object.entries(tree)) {
    const parts = f.split('/').slice(0, -1)
    parts.forEach((_, i) => (nodes[`${root}/${parts.slice(0, i + 1).join('/')}`] ??= { dir: true, text: '', mode: '755', owner: me, group: me }))
    nodes[`${root}/${f}`] = { ...(nodes[`${root}/${f}`] ?? { dir: false, mode: '644', owner: me, group: me }), text, dir: false }
  }
  return { ...shell, nodes }
}

export function git(shell: Shell, args: string[], resolve: (raw: string) => string): Result {
  const [name = '', ...rest] = args
  const flags = rest.filter((a) => a.startsWith('-'))
  const words = rest.filter((a) => !a.startsWith('-'))
  const say = (out: string, next = shell): Result => ({ shell: next, out })
  const mkgit = (s: Shell, root: string, repo: Repo): Shell => ({
    ...s,
    repos: { ...s.repos, [root]: repo },
    nodes: {
      ...s.nodes,
      [root]: s.nodes[root] ?? { dir: true, text: '', mode: '755', owner: s.scenario.user, group: s.scenario.user },
      [`${root}/.git`]: { dir: true, text: '', mode: '755', owner: s.scenario.user, group: s.scenario.user },
    },
  })

  if (name === '--version') return say('git version 2.51.0')
  if (name === 'config') {
    const [key = '', value] = words
    if (flags.includes('--list') || flags.includes('-l')) return say(names(shell.gitConfig ?? {}).map((k) => `${k}=${shell.gitConfig![k]}`).join('\n'))
    if (value === undefined) return say(shell.gitConfig?.[key] ?? '')
    return say('', { ...shell, gitConfig: { ...shell.gitConfig, [key]: value } })
  }
  if (name === 'init') {
    const root = resolve(words[0] ?? '.')
    if (shell.repos?.[root]) return say(`Reinitialized existing Git repository in ${root}/.git/`)
    return say(`Initialized empty Git repository in ${root}/.git/`, mkgit(shell, root, { branch: 'main', heads: {}, commits: {}, index: {}, remotes: {}, pushed: {} }))
  }
  if (name === 'clone') {
    const url = words[0] ?? ''
    const source = shell.scenario.remotes?.[url]
    if (!source) throw new ShellError(`fatal: repository '${url}' not found`, 'Проверьте адрес. В имитации доступны только адреса из задания.')
    const dir = words[1] ?? url.split('/').at(-1)!.replace(/\.git$/, '')
    const root = resolve(dir)
    if (shell.nodes[root]) throw new ShellError(`fatal: destination path '${dir}' already exists and is not an empty directory.`, 'Папка с таким именем уже есть.')
    const id = sha256(url + source.message).slice(0, 40)
    const commit = { parent: null, message: source.message, author: source.author, tree: source.files }
    const repo: Repo = { branch: 'main', heads: { main: id }, commits: { [id]: commit }, index: { ...source.files }, remotes: { origin: url }, pushed: { 'origin/main': id } }
    return say(`Cloning into '${dir}'...\nReceiving objects: 100%, done.`, checkout(mkgit(shell, root, repo), root, {}, source.files))
  }

  const known = ['status', 'add', 'commit', 'log', 'diff', 'restore', 'branch', 'switch', 'merge', 'remote', 'push', 'pull', 'rm', 'show']
  if (!known.includes(name)) throw new ShellError(`git: '${name}' is not a git command. See 'git --help'.`, `В имитации есть: init, clone, config, ${known.join(', ')}.`)
  const root = rootOf(shell)
  const repo = shell.repos![root]!
  const { all, ignored } = work(shell, root)
  const save = (change: Partial<Repo>, next = shell): Shell => ({ ...next, repos: { ...next.repos, [root]: { ...repo, ...change } } })
  const head = repo.heads[repo.branch]
  const tracked = Object.fromEntries(Object.keys(repo.index).filter((f) => f in all).map((f) => [f, all[f]!]))
  const untracked = names(all).filter((f) => !(f in repo.index) && !ignored(f))
  const paths = (list: string[], pool: string[]) =>
    list.flatMap((raw) => {
      const p = resolve(raw)
      const rel = p === root ? '' : p.slice(root.length + 1)
      const hit = pool.filter((f) => rel === '' || f === rel || f.startsWith(`${rel}/`))
      if (!hit.length && rel !== '') throw new ShellError(`fatal: pathspec '${raw}' did not match any files`, 'Такого файла нет. Посмотрите имена: git status')
      return hit
    })
  const clean = !changes(headTree(repo), repo.index).length && !changes(repo.index, tracked).length

  switch (name) {
    case 'status': {
      const staged = changes(headTree(repo), repo.index)
      const changed = changes(repo.index, tracked)
      if (flags.some((f) => f === '-s' || f === '--short')) {
        const code = { 'new file': 'A', modified: 'M', deleted: 'D' } as Record<string, string>
        const list = names({ ...Object.fromEntries([...staged, ...changed].map((c) => [c.file, 1])) })
        const mark = (l: typeof staged, f: string) => code[l.find((c) => c.file === f)?.kind ?? ''] ?? ' '
        return say([...list.map((f) => `${mark(staged, f)}${mark(changed, f)} ${f}`), ...untracked.map((f) => `?? ${f}`)].join('\n'))
      }
      const out = [`On branch ${repo.branch}`]
      const up = repo.pushed[`origin/${repo.branch}`]
      if (up && head) {
        const ahead = history(repo).findIndex(([id]) => id === up)
        out.push(ahead > 0 ? `Your branch is ahead of 'origin/${repo.branch}' by ${ahead} commit${ahead > 1 ? 's' : ''}.` : `Your branch is up to date with 'origin/${repo.branch}'.`)
      }
      if (!head) out.push('', 'No commits yet')
      const row = (c: { file: string; kind: string }) => `\t${`${c.kind}:`.padEnd(12)}${c.file}`
      if (staged.length) out.push('', 'Changes to be committed:', ...staged.map(row))
      if (changed.length) out.push('', 'Changes not staged for commit:', ...changed.map(row))
      if (untracked.length) out.push('', 'Untracked files:', '  (use "git add <file>..." to include in what will be committed)', ...untracked.map((f) => `\t${f}`))
      if (!staged.length) out.push('', changed.length ? 'no changes added to commit (use "git add" and/or "git commit -a")' : untracked.length ? 'nothing added to commit but untracked files present (use "git add" to track)' : head ? 'nothing to commit, working tree clean' : 'nothing to commit')
      return say(out.join('\n'))
    }
    case 'add': {
      const list = flags.includes('-A') || flags.includes('--all') ? ['.'] : words
      if (!list.length) throw new ShellError('Nothing specified, nothing added.', 'Укажите файл: git add README.md')
      const bad = list.find((raw) => {
        const rel = resolve(raw).slice(root.length + 1)
        return rel && rel in all && !(rel in repo.index) && ignored(rel)
      })
      if (bad) throw new ShellError(`The following paths are ignored by one of your .gitignore files:\n${bad}`, 'Файл в списке .gitignore, и git его не возьмёт. Обычно так и задумано.')
      const index = { ...repo.index }
      for (const f of paths(list, [...new Set([...Object.keys(repo.index), ...untracked])])) {
        if (f in all) index[f] = all[f]!
        else delete index[f]
      }
      return say('', save({ index }))
    }
    case 'rm': {
      const index = { ...repo.index }
      const nodes = { ...shell.nodes }
      const list = paths(words, Object.keys(index))
      for (const f of list) {
        delete index[f]
        if (!flags.includes('--cached')) delete nodes[`${root}/${f}`]
      }
      return say(list.map((f) => `rm '${f}'`).join('\n'), save({ index }, { ...shell, nodes }))
    }
    case 'commit': {
      const at = rest.findIndex((a) => /^-a?m$/.test(a))
      const message = rest[at + 1]
      if (at === -1 || !message) throw new ShellError('error: switch `m\' requires a value', 'В имитации нет редактора. Сообщение пишут сразу: git commit -m "Что сделано"')
      if (!shell.gitConfig?.['user.name'] || !shell.gitConfig['user.email']) {
        throw new ShellError('Author identity unknown\n\n*** Please tell me who you are.\n\nfatal: unable to auto-detect email address', 'Git должен знать автора: git config --global user.name "Имя" и git config --global user.email "почта"')
      }
      const index = rest[at] === '-am' ? tracked : repo.index
      const diff = changes(headTree(repo), index)
      if (!diff.length) throw new ShellError(`On branch ${repo.branch}\nnothing to commit`, 'В индексе пусто. Сначала git add.')
      const author = `${shell.gitConfig['user.name']} <${shell.gitConfig['user.email']}>`
      const id = sha256(JSON.stringify([head, message, index, author])).slice(0, 40)
      const next = save({ index, heads: { ...repo.heads, [repo.branch]: id }, commits: { ...repo.commits, [id]: { parent: head ?? null, message, author, tree: index } } })
      return say(`[${repo.branch}${head ? '' : ' (root-commit)'} ${id.slice(0, 7)}] ${message}\n ${files(diff.length)}`, next)
    }
    case 'show':
    case 'log': {
      if (!head) throw new ShellError(`fatal: your current branch '${repo.branch}' does not have any commits yet`, 'Истории ещё нет: сделайте первый коммит.')
      const start = words[0] ? Object.keys(repo.commits).find((id) => id.startsWith(words[0]!)) ?? repo.heads[words[0]] : head
      if (!start) throw new ShellError(`fatal: ambiguous argument '${words[0]}': unknown revision`, 'Такого коммита нет. Номера показывает git log --oneline')
      const long = ([id, c]: [string, Commit]) => `commit ${id}\nAuthor: ${c.author}\nDate:   ${DATE}\n\n    ${c.message}`
      if (name === 'show') {
        const c = repo.commits[start]!
        return say(`${long([start, c])}\n\n${patch(repo.commits[c.parent ?? '']?.tree ?? {}, c.tree)}`)
      }
      const limit = Number(flags.find((f) => /^-\d+$/.test(f))?.slice(1) ?? 99)
      const list = history(repo, start).slice(0, limit)
      const full = ([id, c]: [string, Commit]) => (flags.includes('-p') ? `${long([id, c])}\n\n${patch(repo.commits[c.parent ?? '']?.tree ?? {}, c.tree)}` : long([id, c]))
      return say(flags.includes('--oneline') ? list.map(([id, c]) => `${id.slice(0, 7)} ${c.message}`).join('\n') : list.map(full).join('\n\n'))
    }
    case 'diff':
      return say(flags.some((f) => f === '--staged' || f === '--cached') ? patch(headTree(repo), repo.index) : patch(repo.index, tracked))
    case 'restore': {
      if (!words.length) throw new ShellError('fatal: you must specify path(s) to restore', 'Укажите файл: git restore report.md')
      if (flags.includes('--staged')) {
        const index = { ...repo.index }
        for (const f of paths(words, Object.keys(index))) {
          const old = headTree(repo)[f]
          if (old === undefined) delete index[f]
          else index[f] = old
        }
        return say('', save({ index }))
      }
      const back = Object.fromEntries(paths(words, Object.keys(repo.index)).map((f) => [f, repo.index[f]!]))
      return say('', checkout(shell, root, {}, back))
    }
    case 'branch':
      if (flags.includes('-M') && words[0]) return say('', save({ branch: words[0], heads: { ...Object.fromEntries(Object.entries(repo.heads).filter(([b]) => b !== repo.branch)), ...(head ? { [words[0]]: head } : {}) } }))
      if (!words[0]) return say(names(repo.heads).map((b) => `${b === repo.branch ? '*' : ' '} ${b}`).join('\n'))
      if (!head) throw new ShellError("fatal: not a valid object name: 'main'", 'Ветку создают после первого коммита.')
      return say('', save({ heads: { ...repo.heads, [words[0]]: head } }))
    case 'switch': {
      const to = words[0] ?? ''
      const create = flags.includes('-c')
      if (create && repo.heads[to]) throw new ShellError(`fatal: a branch named '${to}' already exists`, 'Такая ветка уже есть. Перейти в неё: git switch имя')
      if (!create && !repo.heads[to]) throw new ShellError(`fatal: invalid reference: ${to}`, 'Такой ветки нет. Создать: git switch -c имя')
      if (create) return say(`Switched to a new branch '${to}'`, save({ branch: to, heads: head ? { ...repo.heads, [to]: head } : repo.heads }))
      const tree = repo.commits[repo.heads[to]!]!.tree
      if (!clean && changes(headTree(repo), tree).length) throw new ShellError('error: Your local changes would be overwritten by checkout', 'Сначала сохраните правки: git add и git commit.')
      return say(`Switched to branch '${to}'`, save({ branch: to, index: { ...tree } }, checkout(shell, root, headTree(repo), tree)))
    }
    case 'merge': {
      const to = repo.heads[words[0] ?? '']
      if (!to) throw new ShellError(`merge: ${words[0] ?? ''} - not something we can merge`, 'Укажите имя существующей ветки.')
      if (to === head || history(repo).some(([id]) => id === to)) return say('Already up to date.')
      if (head && !history(repo, to).some(([id]) => id === head)) throw new ShellError('CONFLICT: histories diverged', 'Обе ветки ушли вперёд. Такое слияние в имитации не показано.')
      const tree = repo.commits[to]!.tree
      const n = changes(headTree(repo), tree).length
      return say(`Updating ${head?.slice(0, 7)}..${to.slice(0, 7)}\nFast-forward\n ${files(n)}`, save({ heads: { ...repo.heads, [repo.branch]: to }, index: { ...tree } }, checkout(shell, root, headTree(repo), tree)))
    }
    case 'remote':
      if (words[0] === 'add' && words[1] && words[2]) {
        if (repo.remotes[words[1]]) throw new ShellError(`error: remote ${words[1]} already exists.`, 'Адрес с таким именем уже записан. Посмотреть: git remote -v')
        return say('', save({ remotes: { ...repo.remotes, [words[1]]: words[2] } }))
      }
      return say(names(repo.remotes).flatMap((r) => (flags.includes('-v') ? [`${r}\t${repo.remotes[r]} (fetch)`, `${r}\t${repo.remotes[r]} (push)`] : [r])).join('\n'))
    case 'pull':
      if (!repo.remotes.origin) throw new ShellError('fatal: no remote repository specified', 'Сначала подключите адрес: git remote add origin адрес')
      return say('Already up to date.')
    default: {
      const remote = words[0] ?? 'origin'
      const branch = words[1] ?? repo.branch
      const key = `${remote}/${branch}`
      if (!repo.remotes[remote]) throw new ShellError(`fatal: '${remote}' does not appear to be a git repository`, 'Адрес не подключён: git remote add origin адрес')
      if (!repo.heads[branch]) throw new ShellError(`error: src refspec ${branch} does not match any`, 'В этой ветке ещё нет коммитов.')
      if (!repo.pushed[key] && !flags.some((f) => f === '-u' || f === '--set-upstream')) throw new ShellError(`fatal: The current branch ${branch} has no upstream branch.`, `Первый раз ветку связывают с сервером: git push -u origin ${branch}`)
      if (repo.pushed[key] === repo.heads[branch]) return say('Everything up-to-date')
      const from = repo.pushed[key]?.slice(0, 7)
      const to = repo.heads[branch]!
      const line = from ? `   ${from}..${to.slice(0, 7)}  ${branch} -> ${branch}` : ` * [new branch]      ${branch} -> ${branch}\nbranch '${branch}' set up to track '${key}'.`
      return say(`To ${repo.remotes[remote]}\n${line}`, save({ pushed: { ...repo.pushed, [key]: to } }))
    }
  }
}
