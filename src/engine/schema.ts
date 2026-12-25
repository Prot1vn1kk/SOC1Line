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

export const lessonSchema = z.object({
  quiz: z.array(questionSchema).min(3).max(5),
  practice: z.array(z.discriminatedUnion('type', [matchSchema, casesSchema])).min(1),
  explain: z.object({ prompt: text, reference: text, checklist: z.array(text).min(2) }),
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
        minutes: z.number().int().min(5).max(40),
      }),
    ),
  }),
)

export type Question = z.infer<typeof questionSchema>
export type MatchTask = z.infer<typeof matchSchema>
export type CasesTask = z.infer<typeof casesSchema>
export type LessonTasks = z.infer<typeof lessonSchema>
export type ModuleTest = z.infer<typeof testSchema>
export type ModuleInfo = z.infer<typeof modulesSchema>[number]
