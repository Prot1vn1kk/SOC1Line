import { z } from 'zod'

const text = z.string().trim().min(1)

export const optionSchema = z.object({
  text,
  /** Почему этот вариант верен или неверен. */
  why: text,
})

export const questionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    /** Навык, в который идёт оценка. Для вопросов урока берётся навык урока. */
    skill: z.string().optional(),
    /** Описание ситуации перед вопросом. */
    situation: text.optional(),
    question: text,
    options: z.array(optionSchema).min(3).max(5),
    /** Номер единственного верного варианта, считая с нуля. */
    answer: z.number().int().min(0),
  })
  .refine((q) => q.answer < q.options.length, 'answer указывает на несуществующий вариант')
  .refine(
    (q) => new Set(q.options.map((o) => o.text.toLowerCase())).size === q.options.length,
    'варианты ответа повторяются',
  )

export const matchSchema = z.object({
  type: z.literal('match'),
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: text,
  intro: text,
  pairs: z
    .array(
      z.object({
        left: text,
        right: text,
        /** Подсказка при ошибке: на что смотреть в описании. */
        hint: text,
        /** Разбор после верного ответа. */
        why: text,
      }),
    )
    .min(3)
    .max(8),
})

export const casesSchema = z.object({
  type: z.literal('cases'),
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: text,
  intro: text,
  questions: z.array(questionSchema).min(1),
})

/** Задачи на подсети: адреса и ответы считает сайт. */
export const subnetSchema = z.object({
  type: z.literal('subnet'),
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: text,
  intro: text,
  /** Длины маски, из которых берутся задачи. */
  prefixes: z.array(z.number().int().min(8).max(30)).min(1),
  count: z.number().int().min(1).max(6),
})

/** Расстановка по порядку: в файле пункты уже стоят верно. */
export const orderSchema = z.object({
  type: z.literal('order'),
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: text,
  intro: text,
  items: z.array(z.object({ text, why: text })).min(3).max(8),
})

/** Просмотр журнала с поиском и фильтром, вопросы по нему. */
export const eventsSchema = z.object({
  type: z.literal('events'),
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: text,
  intro: text,
  rows: z
    .array(
      z.strictObject({
        time: text,
        event: z.number().int(),
        host: text,
        title: text,
        /** Поля события: видны после нажатия на строку. */
        fields: z.record(z.string(), z.string()),
      }),
    )
    .min(8)
    .max(60),
  questions: z.array(questionSchema).min(1),
})

/** Карточка инцидента: у каждого поля один верный вариант. */
export const cardSchema = z.object({
  type: z.literal('card'),
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: text,
  intro: text,
  fields: z.array(questionSchema).min(3).max(8),
})

const checkSchema = z.strictObject({
  command: text.optional(),
  out: text.optional(),
  match: text.optional(),
  cwd: text.optional(),
  exists: text.optional(),
  missing: text.optional(),
  file: z.strictObject({ path: text, has: text }).optional(),
  mode: z.strictObject({ path: text, is: z.string().regex(/^[0-7]{3}$/) }).optional(),
  gone: z.number().int().optional(),
  err: text.optional(),
})

/** Шаг «Linux»: теория в Markdown, выдуманная машина и задания в имитации терминала. */
export const labSchema = z.strictObject({
  intro: z.string().min(200),
  scenario: z.strictObject({
    user: text,
    host: text,
    cwd: z.string().startsWith('/'),
    files: z.record(z.string().startsWith('/'), z.string()),
    access: z.record(z.string(), z.string().regex(/^[0-7]{3}( [a-z_-]+){0,2}$/)).optional(),
    processes: z
      .array(z.strictObject({ pid: z.number(), ppid: z.number(), user: text, command: text, cpu: z.string().optional() }))
      .optional(),
    commands: z.record(z.string(), z.string()).optional(),
    captures: z.record(z.string(), z.array(z.record(z.string(), z.string())).min(1)).optional(),
    remotes: z.record(z.string(), z.strictObject({ files: z.record(z.string(), z.string()), message: text, author: text })).optional(),
  }),
  missions: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[a-z0-9-]+$/),
        task: text,
        hint: text,
        solution: text,
        check: checkSchema.refine((c) => Object.keys(c).length > 0, 'пустая проверка'),
        why: text,
        repeat: z.boolean().optional(),
      }),
    )
    .min(4)
    .max(10),
})

export const lessonSchema = z.object({
  quiz: z.array(questionSchema).min(3).max(5),
  practice: z.array(z.discriminatedUnion('type', [matchSchema, casesSchema, subnetSchema, orderSchema, eventsSchema, cardSchema])).min(1),
  lab: labSchema,
  explain: z.object({ prompt: text, reference: text, checklist: z.array(text).min(2) }),
  /** Практическое применение: случай с работы, польза в обычной жизни и дело на сегодня. */
  life: z.strictObject({
    work: z.strictObject({ situation: z.string().min(60), action: z.string().min(60), result: z.string().min(40) }),
    home: z.string().min(60),
    /** Что сделать самому за несколько минут. Показывается в итоге урока. */
    today: z.string().min(40),
  }),
  /** Настоящие команды для виртуальной машины. */
  vm: z
    .object({
      system: text,
      steps: z.array(z.object({ command: text, look: text })).min(1),
      /** Чем отличается то же задание на Ubuntu. */
      ubuntu: text.optional(),
    })
    .optional(),
  sources: z.array(z.object({ title: text, url: z.url({ protocol: /^https$/ }) })).min(1),
  checked: z.iso.date(),
})

export const testSchema = z.object({ questions: z.array(questionSchema).min(5) })

export const modulesSchema = z.array(
  z.object({
    id: z.string().regex(/^\d{2}-[a-z0-9-]+$/),
    title: text,
    about: text,
    lessons: z.array(
      z.object({
        id: z.string().regex(/^\d{2}-[a-z0-9-]+$/),
        title: text,
        skill: text,
        minutes: z.number().int().min(5).max(60),
        /** Чему учит шаг «Linux». Сами команды — в commands.json. */
        linux: z.strictObject({ skill: text }),
      }),
    ),
  }),
)

/** Новые команды каждого урока: «модуль/урок» → список. */
export const commandsSchema = z.record(
  z.string(),
  z
    .array(
      z.strictObject({
        name: text,
        what: text,
        example: text,
        parts: z.array(z.tuple([text, text])).min(1).optional(),
        use: z.string().min(30),
      }),
    )
    .min(1),
)

export type Question = z.infer<typeof questionSchema>
export type MatchTask = z.infer<typeof matchSchema>
export type SubnetPractice = z.infer<typeof subnetSchema>
export type OrderTask = z.infer<typeof orderSchema>
export type EventsTask = z.infer<typeof eventsSchema>
export type CardTask = z.infer<typeof cardSchema>
export type CasesTask = z.infer<typeof casesSchema>
export type LessonTasks = z.infer<typeof lessonSchema>
export type ModuleTest = z.infer<typeof testSchema>
export type ModuleInfo = z.infer<typeof modulesSchema>[number]
