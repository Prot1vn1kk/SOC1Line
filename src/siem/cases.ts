import type { SiemEvent } from '../engine/dql'
import {
  clock,
  connected,
  dnsQuery,
  every,
  fileCreated,
  inOrder,
  logon,
  office,
  PEOPLE,
  person,
  proxy,
  registrySet,
  shareOpened,
  stamp,
  started,
  vpn,
} from './events'

interface Base {
  id: string
  text: string
  hint: string
  /** Запрос, который находит ответ. Его показывает вторая подсказка, и по нему проверяется задание. */
  solution: string
  /** Почему так: показывается после ответа. */
  why: string
}
export type SiemTask = Base &
  (
    | /** На экране должны остаться ровно те события, что находит solution. */ { type: 'find' }
    | /** Значение поля, которое чаще всего встречается в найденном. */ { type: 'answer'; field: string; answer: string; label: string }
    | /** Первый вариант верный, на экране порядок другой. */ { type: 'choice'; options: { text: string; why: string }[] }
  )

export interface SiemCase {
  id: string
  title: string
  about: string
  minutes: number
  /** Границы журнала. */
  from: string
  to: string
  brief: string
  facts: [string, string][]
  events: () => SiemEvent[]
  tasks: SiemTask[]
  /** Что записать в карточку алерта. */
  report: string
  lessons: string[]
}

const servers = (day: string, from: string, times: number) => [
  ...every(day, from, 20, times, (t) => logon(t, true, 'svc-monitor', 'srv-files', '192.168.10.9', 3), 40, 'm1'),
  ...every(day, from, 30, Math.floor(times / 1.5), (t) => logon(t, true, 'svc-monitor', 'srv-buh', '192.168.10.9', 3), 40, 'm2'),
]

const first: SiemCase = {
  id: 'first',
  title: 'Первые запросы',
  about: 'Обычный рабочий день. Учимся искать: поле, значение, and, or, not, звёздочка и время',
  minutes: 15,
  from: '2026-12-21T08:00:00',
  to: '2026-12-21T18:00:00',
  brief:
    'Понедельник, 21 декабря, в магазине «Северный чай» ничего страшного не случилось. Поэтому журнал этого дня удобен, чтобы разобраться с окном поиска. Задания идут от простого к сложному.',
  facts: [
    ['4624', 'вход удался'],
    ['4625', 'вход не удался'],
    ['srv-files', 'сервер с общими папками'],
    ['sales-04 … sales-06', 'компьютеры отдела продаж'],
  ],
  events: () => {
    const day = '2026-12-21'
    const at = (t: string) => stamp(day, clock(t))
    const fail = (t: string, user: string, host = 'srv-files') => logon(at(t), false, user, host, person(user).ip, 3)
    return inOrder([
      ...office('first', day, '08:50', '17:55', { sites: 11, shares: 5, apps: 4 }),
      ...PEOPLE.map((p, i) => logon(stamp(day, clock('08:41') + i * 173), true, p.user, p.host, '127.0.0.1', 2)),
      ...['09:12:05', '09:12:31', '09:13:02', '09:13:40', '09:14:22'].map((t) => fail(t, 'gromov')),
      logon(at('09:21:10'), true, 'gromov', 'srv-files', person('gromov').ip, 3),
      fail('11:46:12', 'orlova', 'srv-buh'),
      fail('13:08:44', 'lapina'),
      fail('13:09:03', 'lapina'),
      fail('15:31:50', 'panin'),
    ])
  },
  tasks: [
    {
      id: 'field',
      type: 'find',
      text: 'Оставьте на экране только неудачные входы. Их номер — 4625, он лежит в поле event.code.',
      hint: 'Запрос строится так: имя поля, двоеточие, значение. Напишите его в строке поиска и нажмите «Найти».',
      solution: 'event.code: 4625',
      why: 'Поле и значение — основа любого запроса. Из сотен записей осталось девять, их уже можно прочитать глазами.',
    },
    {
      id: 'and',
      type: 'find',
      text: 'Теперь только неудачные входы пользователя gromov.',
      hint: 'Второе условие добавляют через and. Имя лежит в поле user.name.',
      solution: 'event.code: 4625 and user.name: gromov',
      why: 'and оставляет записи, где верны оба условия. Пять ошибок за две минуты, а в 09:21 вход удался: похоже на забытый пароль.',
    },
    {
      id: 'not',
      type: 'find',
      text: 'А кто ещё ошибался? Покажите неудачные входы всех, кроме gromov.',
      hint: 'Слово not убирает лишнее. Его ставят перед условием: and not поле: значение.',
      solution: 'event.code: 4625 and not user.name: gromov',
      why: 'not отсекает то, что вы уже проверили. Так разбирают длинный список: объяснили одну группу, убрали её и смотрите остаток.',
    },
    {
      id: 'or',
      type: 'find',
      text: 'Покажите все входы на srv-files, и удачные, и неудачные.',
      hint: 'Нужны два номера сразу: 4624 и 4625. Их пишут в скобках через or: поле: (одно or другое).',
      solution: 'host.name: srv-files and event.code: (4624 or 4625)',
      why: 'Скобки объединяют варианты одного поля. Без скобок and связал бы сервер только с первым номером, и в ответ попали бы чужие компьютеры.',
    },
    {
      id: 'wildcard',
      type: 'find',
      text: 'Покажите всё, что записали компьютеры отдела продаж. Их имена начинаются на sales.',
      hint: 'Звёздочка заменяет любое окончание: sales*. Кавычки здесь не нужны, внутри них звёздочка — обычный символ.',
      solution: 'host.name: sales*',
      why: 'Звёздочка выручает, когда у имён общее начало. Одна запись заменила список из трёх компьютеров.',
    },
    {
      id: 'top',
      type: 'answer',
      text: 'Какой сайт сотрудники открывали чаще всего?',
      hint: 'Ничего печатать не нужно. Очистите запрос и раскройте поле url.domain в списке полей: там самые частые значения.',
      solution: 'url.domain: *',
      field: 'url.domain',
      answer: 'mail.corp.example',
      label: 'Имя сайта',
      why: 'Список частых значений отвечает на вопрос «кто или что чаще всего» без единого запроса. С него удобно начинать, когда неизвестно, что искать.',
    },
    {
      id: 'time',
      type: 'find',
      text: 'Оставьте события с 13:00 до 13:30. Запрос очистите, а время выберите на графике.',
      hint: 'Каждый столбик графика — полчаса. Нажмите на столбик 13:00. Вернуться ко всему дню поможет «Сбросить время».',
      solution: '@timestamp >= "2026-12-21T13:00" and @timestamp < "2026-12-21T13:30"',
      why: 'Время сужают первым: и поиск быстрее, и лишнего меньше. При разборе алерта обычно берут 15 минут до него и 15 после.',
    },
  ],
  report:
    'Подозрительного нет. У gromov пять неудачных входов на srv-files с 09:12 до 09:14 с его же компьютера 192.168.10.52, в 09:21 вход удался. Ещё четыре ошибки у трёх сотрудников, подряд не больше двух.',
  lessons: ['04-soc/01-siem', '04-soc/02-triage'],
}

const sprayed = ['gromov', 'panin', 'lapina', 'zueva', 'kirillov', 'orlova', 'mironova', 'sedova']
const spray: SiemCase = {
  id: 'spray',
  title: 'Ночные входы в VPN',
  about: 'Правило заметило много неудачных входов. Нужно понять, что это было и чем кончилось',
  minutes: 20,
  from: '2026-12-22T00:00:00',
  to: '2026-12-22T08:00:00',
  brief:
    'Вторник, 22 декабря, 08:05. В очереди алерт среднего уровня: «Много неудачных входов в VPN». Ночью никто не дежурил. Выясните, кто пытался войти, получилось ли и что было дальше.',
  facts: [
    ['vpn', 'источник записей о входах через VPN, поле event.module'],
    ['4624, 4625', 'вход на компьютер удался, не удался'],
    ['5140', 'открыли общую папку'],
    ['10.8.0.0/24', 'адреса, которые VPN выдаёт подключившимся'],
    ['svc-monitor', 'служебная запись системы наблюдения, входит на серверы по расписанию'],
  ],
  events: () => {
    const day = '2026-12-22'
    const at = (t: string) => stamp(day, clock(t))
    const attacker = '203.0.113.77'
    const inside = '10.8.0.14'
    return inOrder([
      ...servers(day, '00:03', 24),
      vpn(at('00:38:12'), true, 'titov', '198.51.100.14', '10.8.0.11'),
      ...['00:52:40', '02:31:07', '04:18:55', '05:44:19'].map((t, i) => vpn(at(t), false, ['admin', 'test', 'admin', 'guest'][i]!, ['192.0.2.18', '192.0.2.201', '192.0.2.64', '192.0.2.18'][i]!)),
      ...['01:10', '02:10', '03:10'].flatMap((start, round) =>
        sprayed.map((user, i) => {
          const hit = round === 2 && user === 'zueva'
          return vpn(stamp(day, clock(start) + i * 37 + round * 5), hit, user, attacker, hit ? inside : undefined)
        }),
      ),
      ...['03:15:02', '03:15:20', '03:16:11', '03:17:48'].map((t) => logon(at(t), false, 'zueva', 'srv-buh', inside, 3)),
      logon(at('03:20:36'), true, 'zueva', 'srv-files', inside, 3),
      shareOpened(at('03:20:41'), 'zueva', 'srv-files', inside, '\\\\*\\Договоры'),
      shareOpened(at('03:24:10'), 'zueva', 'srv-files', inside, '\\\\*\\Клиенты'),
      shareOpened(at('03:31:55'), 'zueva', 'srv-files', inside, '\\\\*\\Клиенты'),
      vpn(at('07:08:33'), true, 'kirillov', '198.51.100.77', '10.8.0.15'),
      vpn(at('07:31:02'), false, 'sedova', '198.51.100.120'),
      vpn(at('07:31:29'), true, 'sedova', '198.51.100.120', '10.8.0.16'),
      ...office('spray', day, '07:30', '07:59', { sites: 2, shares: 1, apps: 1 }, PEOPLE.slice(5)),
    ])
  },
  tasks: [
    {
      id: 'failed',
      type: 'find',
      text: 'Найдите все неудачные входы в VPN.',
      hint: 'Источник записи лежит в event.module, итог — в event.outcome. Нужны оба условия.',
      solution: 'event.module: vpn and event.outcome: failure',
      why: 'Посмотрите на график: три ровные группы через час. Сотрудники так не ошибаются.',
    },
    {
      id: 'address',
      type: 'answer',
      text: 'С какого адреса пришло больше всего неудачных попыток?',
      hint: 'Оставьте прошлый запрос и раскройте поле source.ip: самые частые значения посчитаны.',
      solution: 'event.module: vpn and event.outcome: failure',
      field: 'source.ip',
      answer: '203.0.113.77',
      label: 'IP-адрес',
      why: 'С этого адреса 23 попытки. Остальные чужие адреса попробовали по одному-два раза: это обычный фон интернета.',
    },
    {
      id: 'kind',
      type: 'choice',
      text: 'Посмотрите, какие имена пробовали с 203.0.113.77 и сколько раз каждое. Что это?',
      hint: 'Отфильтруйте по этому адресу и раскройте поле user.name.',
      solution: 'source.ip: 203.0.113.77',
      options: [
        { text: 'Распыление пароля', why: 'Один пароль на многих записях. Восемь имён, по три попытки на каждое, с часовым перерывом. Так обходят блокировку за частые ошибки.' },
        { text: 'Подбор пароля к одной записи', why: 'Тогда было бы одно имя и десятки попыток подряд. Здесь восемь имён поровну.' },
        { text: 'Сотрудник забыл пароль', why: 'Забывчивый человек вводит своё имя, а не восемь разных, и не ждёт ровно час.' },
      ],
      why: 'Список имён совпадает с настоящими сотрудниками. Значит, имена нападающий узнал заранее.',
    },
    {
      id: 'hacked',
      type: 'answer',
      text: 'Одна попытка с этого адреса удалась. Чья учётная запись взломана?',
      hint: 'К адресу добавьте условие на итог: event.outcome: success.',
      solution: 'source.ip: 203.0.113.77 and event.outcome: success',
      field: 'user.name',
      answer: 'zueva',
      label: 'Имя пользователя',
      why: 'Вход удался в 03:12. С этой минуты это уже не попытка, а инцидент: у чужого человека есть рабочий пароль.',
    },
    {
      id: 'inside',
      type: 'answer',
      text: 'Какой внутренний адрес VPN выдал этому сеансу?',
      hint: 'Раскройте найденное событие и посмотрите поле vpn.assigned_ip.',
      solution: 'source.ip: 203.0.113.77 and event.outcome: success',
      field: 'vpn.assigned_ip',
      answer: '10.8.0.14',
      label: 'IP-адрес',
      why: 'После входа нападающий ходит по сети под этим адресом. Внешнего адреса в записях серверов уже не будет.',
    },
    {
      id: 'trail',
      type: 'find',
      text: 'Покажите всё, что делали с этого внутреннего адреса.',
      hint: 'Теперь адрес 10.8.0.14 стоит в поле source.ip.',
      solution: 'source.ip: 10.8.0.14',
      why: 'Четыре отказа на srv-buh, потом вход на srv-files и две папки: «Договоры» и «Клиенты». Переход к новому адресу — главный шаг: по старому этого не увидеть.',
    },
    {
      id: 'decision',
      type: 'choice',
      text: 'Что вы сделаете с алертом?',
      hint: 'Вспомните, чем кончилось: вход удался, папки с клиентами открывали.',
      solution: 'source.ip: (203.0.113.77 or 10.8.0.14)',
      options: [
        { text: 'Срочно передам на L2', why: 'Есть взломанная запись и доступ к папке «Клиенты». L2 отключит запись и сеанс, а уровень алерта поднимут.' },
        { text: 'Закрою: zueva вошла с верным паролем', why: 'Пароль верный, но до этого с того же адреса пробовали ещё семь чужих имён. Сама Зуева так бы не сделала.' },
        { text: 'Попрошу заблокировать 203.0.113.77 и закрою', why: 'Пароль остался у нападающего, он войдёт с другого адреса. Блокировка адреса нужна, но её мало.' },
      ],
      why: 'Алерт пришёл со средним уровнем, а оказался инцидентом. Уровень ставит правило, решение принимаете вы.',
    },
  ],
  report:
    '22 декабря с 01:10 до 03:14 с адреса 203.0.113.77 шло распыление пароля в VPN: 8 учётных записей, 24 попытки. В 03:12 удался вход под zueva, выдан адрес 10.8.0.14. С него четыре отказа на srv-buh, вход на srv-files в 03:20, открыты папки «Договоры» и «Клиенты». Копировали ли файлы, по этим записям не видно. Нужно: отключить запись zueva и её сеансы, сменить пароль, проверить остальные семь записей.',
  lessons: ['03-attacks/02-passwords', '04-soc/05-netdef', '04-soc/03-irp'],
}

// Вместо команды внутри лежит безобидная строка-комментарий: «# учебный пример».
const ENCODED = 'IwAgAEMERwQ1BDEEPQRLBDkEIAA/BEAEOAQ8BDUEQAQ='
const mail: SiemCase = {
  id: 'mail',
  title: 'Счёт из почты',
  about: 'Word запустил PowerShell. Проследите цепочку и найдите второй заражённый компьютер',
  minutes: 25,
  from: '2026-12-23T09:00:00',
  to: '2026-12-23T13:00:00',
  brief:
    'Среда, 23 декабря. Мария Миронова из бухгалтерии открыла вложение «Счёт_декабрь.docm» и позвонила в поддержку: документ пустой. Проверьте, что произошло на её компьютере и только ли на нём.',
  facts: [
    ['1', 'запустилась программа (Sysmon)'],
    ['3', 'программа подключилась к адресу'],
    ['11', 'создан файл'],
    ['13', 'изменён реестр'],
    ['22', 'программа спросила имя у DNS'],
    ['buh-04', 'компьютер Мироновой'],
    ['inventory.ps1', 'скрипт администратора Титова, собирает список программ'],
  ],
  events: () => {
    const day = '2026-12-23'
    const at = (t: string) => stamp(day, clock(t))
    const m = person('mironova')
    const s = person('sedova')
    const c2 = '198.51.100.23'
    const browse = office('mail', day, '09:00', '12:59', { sites: 6, shares: 2, apps: 9 })
    const usual = PEOPLE.flatMap((p) => [
      ...every(day, '09:06', 55, 4, (t) => connected(t, p, 'chrome.exe', '192.0.2.40'), 1500, `${p.user}c`),
      ...every(day, '09:11', 70, 3, (t) => connected(t, p, 'outlook.exe', '192.168.10.8'), 1500, `${p.user}o`),
      ...every(day, '09:03', 60, 3, (t) => dnsQuery(t, p, 'chrome.exe', 'news.example'), 1500, `${p.user}d`),
    ])
    const inventory = ['sales-04', 'sales-05', 'srv-files', 'hr-01'].map((host, i) =>
      started(stamp(day, clock('10:00') + i * 41), { user: 'SYSTEM', host }, 'powershell.exe', 'svchost.exe', `powershell.exe -NoProfile -File C:\\Admin\\inventory.ps1${i % 2 ? '' : ' -Encoding utf8'}`),
    )
    const home = 'C:\\Users\\mironova\\AppData'
    return inOrder([
      ...browse,
      ...usual,
      ...inventory,
      started(at('11:42:08'), person('titov'), 'powershell.exe', 'explorer.exe', 'powershell.exe'),
      fileCreated(at('10:32:10'), m, 'outlook.exe', `${home}\\Local\\Microsoft\\Windows\\INetCache\\Content.Outlook\\Счёт_декабрь.docm`),
      started(at('10:32:14'), m, 'winword.exe', 'outlook.exe', 'winword.exe /n "Счёт_декабрь.docm"'),
      started(at('10:32:31'), m, 'powershell.exe', 'winword.exe', `powershell.exe -w hidden -enc ${ENCODED}`),
      dnsQuery(at('10:32:33'), m, 'powershell.exe', 'update-docs.example'),
      connected(at('10:32:34'), m, 'powershell.exe', c2),
      fileCreated(at('10:32:51'), m, 'powershell.exe', `${home}\\Roaming\\winupd.exe`),
      started(at('10:32:58'), m, 'winupd.exe', 'powershell.exe'),
      registrySet(at('10:33:05'), m, 'winupd.exe', 'HKU\\mironova\\Software\\Microsoft\\Windows\\CurrentVersion\\Run\\winupd'),
      ...every(day, '10:33:12', 15, 10, (t) => connected(t, m, 'winupd.exe', c2), 3),
      fileCreated(at('11:05:40'), m, 'winupd.exe', '\\\\srv-files\\Общая\\premii.exe'),
      started(at('11:21:03'), s, 'premii.exe', 'explorer.exe', '\\\\srv-files\\Общая\\premii.exe'),
      ...every(day, '11:21:09', 15, 7, (t) => connected(t, s, 'premii.exe', c2), 3),
    ])
  },
  tasks: [
    {
      id: 'powershell',
      type: 'find',
      text: 'Найдите все запуски powershell.exe на всех компьютерах.',
      hint: 'Запуск программы — событие 1. Имя программы лежит в process.name.',
      solution: 'event.code: 1 and process.name: powershell.exe',
      why: 'Шесть запусков за утро. PowerShell сам по себе не вредоносный: им пользуется и администратор. Важно, кто его запустил и с какой строкой.',
    },
    {
      id: 'parent',
      type: 'answer',
      text: 'На каком компьютере PowerShell запустил Word?',
      hint: 'Кто запустил программу, записано в process.parent.name. Word — это winword.exe.',
      solution: 'process.name: powershell.exe and process.parent.name: winword.exe',
      field: 'host.name',
      answer: 'buh-04',
      label: 'Имя компьютера',
      why: 'Офисной программе незачем запускать командную строку. Связка Word → PowerShell — один из самых надёжных признаков вредоносного вложения.',
    },
    {
      id: 'encoded',
      type: 'find',
      text: 'Нападающие прячут команду ключом -enc. Найдите командные строки, где встречается enc.',
      hint: 'Поле process.command_line, значение со звёздочками с двух сторон: *enc*.',
      solution: 'process.command_line: *enc*',
      why: 'Нашлось три строки, а плохая одна. У двух других ключ -Encoding скрипта inventory.ps1. Широкий поиск всегда приносит лишнее, поэтому каждую находку читают.',
    },
    {
      id: 'address',
      type: 'answer',
      text: 'К какому внешнему адресу подключился PowerShell на buh-04?',
      hint: 'Подключение — событие 3. Добавьте компьютер и программу, адрес будет в destination.ip.',
      solution: 'host.name: buh-04 and event.code: 3 and process.name: powershell.exe',
      field: 'destination.ip',
      answer: '198.51.100.23',
      label: 'IP-адрес',
      why: 'Через 17 секунд после этого подключения появился файл winupd.exe. Значит, с адреса скачали вторую программу.',
    },
    {
      id: 'scope',
      type: 'find',
      text: 'Теперь у вас есть адрес. Покажите все обращения к нему со всех компьютеров.',
      hint: 'Ищите только по destination.ip, без имени компьютера и программы.',
      solution: 'destination.ip: 198.51.100.23',
      why: 'Поиск по найденному следу показывает масштаб. Имена программ разные, а адрес один: по имени winupd.exe вы бы второй компьютер не нашли.',
    },
    {
      id: 'second',
      type: 'answer',
      text: 'Какой ещё компьютер обращается к этому адресу?',
      hint: 'В том же поиске раскройте поле host.name.',
      solution: 'destination.ip: 198.51.100.23 and not host.name: buh-04',
      field: 'host.name',
      answer: 'hr-01',
      label: 'Имя компьютера',
      why: 'winupd.exe положила в общую папку файл premii.exe, а Седова из отдела кадров его открыла. Следов письма на её компьютере нет.',
    },
    {
      id: 'action',
      type: 'choice',
      text: 'Что делать первым?',
      hint: 'Обе программы работают прямо сейчас, а файл всё ещё лежит в общей папке.',
      solution: 'file.path: *premii.exe',
      options: [
        { text: 'Передать на L2 оба компьютера и файл в папке', why: 'И предложить изоляцию: она остановит связь и сохранит память. Файл в общей папке опасен для всех, его тоже нужно назвать.' },
        { text: 'Попросить Миронову выключить компьютер и закрыть алерт', why: 'Выключение сотрёт память, а второй компьютер и файл в папке останутся.' },
        { text: 'Удалить winupd.exe и продолжить наблюдение', why: 'L1 ничего не удаляет: пропадёт улика. И автозапуск, и второй компьютер останутся.' },
      ],
      why: 'Хорошая передача называет всё, что затронуто: buh-04, hr-01, адрес, файлы и автозапуск.',
    },
  ],
  report:
    '23 декабря в 10:32 на buh-04 (mironova) из письма открыт «Счёт_декабрь.docm». Word запустил PowerShell со скрытой командой, тот подключился к 198.51.100.23 (update-docs.example) и создал winupd.exe. Программа прописалась в автозапуск (раздел Run) и обращается к адресу каждые 15 минут. В 11:05 она положила premii.exe в общую папку на srv-files, в 11:21 файл запустили на hr-01 (sedova), он обращается туда же. Нужно: изолировать оба компьютера, закрыть доступ к файлу, найти письмо у остальных.',
  lessons: ['03-attacks/01-phishing', '03-attacks/03-malware', '04-soc/03-irp'],
}

const beacon: SiemCase = {
  id: 'beacon',
  title: 'Ночной маяк',
  about: 'Ночью в офисе пусто, а один компьютер продолжает ходить в интернет',
  minutes: 25,
  from: '2026-12-24T20:00:00',
  to: '2026-12-25T04:00:00',
  brief:
    'Пятница, 25 декабря, утро. Прокси прислал алерт: «Большая отправка данных ночью», 03:12, компьютер склада sklad-02. Разберитесь, что уходило, куда и какая программа это делала.',
  facts: [
    ['192.168.10.52', 'адрес sklad-02, за ним работает gromov, ушёл домой в 18:10'],
    ['proxy', 'записи о сайтах. Компьютер в них виден по source.ip'],
    ['source.bytes', 'сколько отправили наружу, в байтах: 50 МБ — это 50000000'],
    ['backup.example', 'хранилище резервных копий. srv-files шлёт их каждую ночь в 02:00'],
    ['updates.example', 'проверка обновлений, раз в час со всех компьютеров'],
  ],
  events: () => {
    const day = '2026-12-24'
    const at = (t: string) => stamp(day, clock(t))
    const g = person('gromov')
    const backup = { user: 'svc-backup', ip: '192.168.10.5' }
    return inOrder([
      ...PEOPLE.flatMap((p) => every(day, '20:02', 60, 8, (t) => proxy(t, p, 'updates.example', 'GET', 640), 900, `${p.user}u`)),
      ...office('beacon', day, '20:00', '21:20', { sites: 9, shares: 2, apps: 2 }, [person('lapina'), person('kirillov'), person('titov')]),
      ...servers(day, '20:05', 24),
      ...['26:00:20', '26:04:10', '26:08:35'].map((t, i) => proxy(at(t), backup, 'backup.example', 'POST', [712_000_000, 698_000_000, 655_000_000][i]!)),
      started(at('20:03:51'), g, 'helper.exe', 'printer_setup.exe', 'C:\\Users\\gromov\\AppData\\Local\\helper.exe'),
      ...every(day, '20:04:10', 10, 48, (t) => proxy(t, g, 'cdn-stat.example', 'GET', 312), 3, 'b'),
      ...every(day, '20:04:08', 60, 8, (t) => dnsQuery(t, g, 'helper.exe', 'cdn-stat.example'), 1, 'q'),
      ...every(day, '20:20', 120, 4, (t) => dnsQuery(t, g, 'svchost.exe', 'updates.example'), 60, 'w'),
      started(at('27:09:44'), g, '7z.exe', 'helper.exe', '7z.exe a docs.7z C:\\Users\\gromov\\Documents'),
      dnsQuery(at('27:12:02'), g, 'helper.exe', 'files-drop.example'),
      proxy(at('27:12:05'), g, 'files-drop.example', 'POST', 184_320_000),
    ])
  },
  tasks: [
    {
      id: 'domain',
      type: 'answer',
      text: 'К какому сайту sklad-02 обращался за ночь чаще всего?',
      hint: 'В записях прокси компьютер виден по адресу: source.ip: 192.168.10.52. Потом раскройте поле url.domain.',
      solution: 'source.ip: 192.168.10.52 and event.module: proxy',
      field: 'url.domain',
      answer: 'cdn-stat.example',
      label: 'Имя сайта',
      why: '48 обращений за восемь часов, хотя Громов ушёл в 18:10. Имя похоже на безобидную статистику, так и задумано.',
    },
    {
      id: 'beacons',
      type: 'find',
      text: 'Покажите все обращения этого компьютера к найденному сайту.',
      hint: 'Два условия через and: source.ip и url.domain.',
      solution: 'source.ip: 192.168.10.52 and url.domain: cdn-stat.example',
      why: 'Посмотрите на график: столбики одной высоты всю ночь. У живого человека так не бывает.',
    },
    {
      id: 'rhythm',
      type: 'choice',
      text: 'По каким признакам видно, что это программа, а не человек?',
      hint: 'Сравните время соседних событий и поле source.bytes в каждом.',
      solution: 'source.ip: 192.168.10.52 and url.domain: cdn-stat.example',
      options: [
        { text: 'Ровно 10 минут между запросами, один размер', why: 'И каждый раз 312 байт. Это маяк: программа отмечается у своего сервера и ждёт команд. Ритм выдаёт её даже внутри HTTPS.' },
        { text: 'Запросов очень много: больше сорока за одну ночь', why: 'Число само по себе ничего не доказывает: почту сотрудники открывают ещё чаще.' },
        { text: 'Запросы идут ночью, когда Громова нет в офисе', why: 'Ночью работают и обновления, и резервные копии. Время подозрительно, но это ещё не доказательство.' },
      ],
      why: 'Обновления тоже ходят по расписанию, поэтому ритм проверяют вместе с адресом: знаком ли сайт и есть ли он у других компьютеров.',
    },
    {
      id: 'big',
      type: 'find',
      text: 'Найдите все отправки больше 50 МБ с любых компьютеров.',
      hint: 'Числа сравнивают знаком: source.bytes > 50000000. Двоеточие здесь не нужно.',
      solution: 'source.bytes > 50000000',
      why: 'Четыре записи. Три из них — резервные копии srv-files на backup.example в 02:00, они ходят каждую ночь. Осталась одна.',
    },
    {
      id: 'exfil',
      type: 'answer',
      text: 'Куда ушли данные, которые не относятся к резервным копиям?',
      hint: 'Добавьте к прошлому запросу and not url.domain: backup.example.',
      solution: 'source.bytes > 50000000 and not url.domain: backup.example',
      field: 'url.domain',
      answer: 'files-drop.example',
      label: 'Имя сайта',
      why: 'В 03:12 с sklad-02 ушло 184 МБ. За три минуты до этого запустился архиватор 7z.exe и собрал папку «Документы».',
    },
    {
      id: 'program',
      type: 'answer',
      text: 'Какая программа на sklad-02 спрашивала у DNS имя cdn-stat.example?',
      hint: 'Прокси программу не видит, а Sysmon видит. Ищите по полю dns.question.name.',
      solution: 'dns.question.name: cdn-stat.example',
      field: 'process.name',
      answer: 'helper.exe',
      label: 'Имя программы',
      why: 'Прокси показал, куда, а Sysmon — кто. helper.exe запустила программа printer_setup.exe, под видом установки принтера.',
    },
    {
      id: 'conclusion',
      type: 'choice',
      text: 'Какая запись в карточке алерта лучше?',
      hint: 'Хорошая запись опирается только на то, что есть в журнале.',
      solution: 'host.name: sklad-02 or source.ip: 192.168.10.52',
      options: [
        { text: 'С 20:04 helper.exe на sklad-02 каждые 10 минут обращалась к cdn-stat.example, в 03:12 на files-drop.example ушло 184 МБ', why: 'Есть время, компьютер, программа, адреса и объём. Каждое слово можно проверить по журналу.' },
        { text: 'Громов ночью украл документы и отправил их на внешний сайт', why: 'Журнал показывает учётную запись, а не человека. Громов ушёл в 18:10, это обвинение без доказательств.' },
        { text: 'На sklad-02 подозрительная активность, похоже на вирус', why: 'Нет ни времени, ни адресов, ни программы. L2 придётся искать всё заново.' },
      ],
      why: 'Факты отдельно, предположения отдельно. Что было в архиве, по этим записям неизвестно, и это тоже пишут.',
    },
  ],
  report:
    '24 декабря в 20:03 на sklad-02 (192.168.10.52, gromov) запустилась helper.exe, родитель printer_setup.exe. С 20:04 она каждые 10 минут обращалась к cdn-stat.example, 48 раз по 312 байт. 25 декабря в 03:09 она запустила 7z.exe, который собрал папку «Документы» в архив. В 03:12 на files-drop.example ушло 184 МБ. Содержимое архива неизвестно. Нужно: изолировать sklad-02, заблокировать оба домена, проверить их у остальных компьютеров.',
  lessons: ['03-attacks/03-malware', '01-net/05-dns-dhcp', '04-soc/07-intel'],
}

export const cases: SiemCase[] = [first, spray, mail, beacon]
