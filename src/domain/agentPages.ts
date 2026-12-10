import { z } from 'zod'
import type { PageSnapshot, PageStep, StepResult } from './pageAgent.ts'

/**
 * AI 자동입력이 채용 사이트 페이지를 보고 만지는 손.
 * 앱에서는 확장 프로그램이, 테스트에서는 가짜 페이지가 이 일을 한다.
 */
export interface AgentPages {
  /** 지금 열려 있는 페이지들의 양식을 읽는다. 칸이나 버튼이 하나도 없는 페이지는 뺀다. */
  look(): Promise<PageSnapshot[]>
  /**
   * 차례로 일을 하고, 일마다 결과를 돌려준다.
   * extra는 이번 일에만 쓰는 이름별 글이다("Claude 앱처럼 채우기"에서 Claude가 쓴 글). 내 정보의 내용에 더해 쓴다.
   */
  act(steps: PageStep[], extra?: Record<string, string>): Promise<StepResult[]>
}

/** AI 자동입력을 끝내지 못한 이유. message는 사용자에게 그대로 보여 주는 문장이다. */
export class AgentError extends Error {}

/** 확장 프로그램이 돌려주는 답. frames에는 닿은 채용 사이트 페이지(프레임)마다 그 페이지가 돌려준 것이 들어 있다. */
export type PagesAnswer = { ok: true; frames: unknown[] } | { ok: false; error: string }

/** 확장 프로그램에서 온 답을 믿을 수 있는 모양으로 바꾼다. 모양이 다르면 실패로 본다. */
export function readPagesAnswer(answer: unknown): PagesAnswer {
  if (typeof answer !== 'object' || answer === null) return { ok: false, error: 'bad-answer' }
  const { ok, frames, error } = answer as { ok?: unknown; frames?: unknown; error?: unknown }
  if (ok === true && Array.isArray(frames)) return { ok: true, frames }
  return { ok: false, error: typeof error === 'string' && error !== '' ? error : 'bad-answer' }
}

// 페이지에서 읽은 글은 그 사이트가 정한 것이다. 길이와 개수를 정해 두고, 넘으면 그 페이지의 답을 버린다.
const text = z.string().max(200)
const id = z.string().min(1).max(40)
const labelled = z.object({ id, text })

const fieldSchema = z.object({
  id,
  kind: z.enum(['text', 'textarea', 'select', 'radio', 'date', 'month']),
  label: text,
  group: text.optional(),
  placeholder: text.optional(),
  name: text.optional(),
  inputType: text.optional(),
  maxLength: z.number().int().nonnegative().optional(),
  filled: z.boolean(),
  readOnly: z.boolean().optional(),
  options: z.array(text).max(60).optional(),
  optionCount: z.number().int().nonnegative().optional(),
})

const lookSchema = z.object({
  kind: z.literal('look'),
  page: z.object({
    title: text,
    host: text,
    fields: z.array(fieldSchema).max(200),
    openers: z.array(labelled).max(100),
  }),
})

const resultSchema = z.union([
  z.object({
    ok: z.literal(true),
    choices: z.array(labelled).max(200).optional(),
    fieldsChanged: z.boolean().optional(),
  }),
  z.object({ ok: z.literal(false), reason: z.string().max(60) }),
])

const actSchema = z.object({
  kind: z.literal('act'),
  results: z.array(z.object({ index: z.number().int().nonnegative(), result: resultSchema })),
})

/** 프레임들이 돌려준 양식을 모은다. 칸도 버튼도 없는 페이지와 모양이 다른 답은 뺀다. */
export function readSnapshots(frames: unknown[]): PageSnapshot[] {
  return frames.flatMap((frame) => {
    const parsed = lookSchema.safeParse(frame)
    if (!parsed.success) return []
    const { page } = parsed.data
    return page.fields.length + page.openers.length > 0 ? [page] : []
  })
}

/** 어느 페이지도 하지 않은 일의 결과. 페이지가 바뀌어 그 칸을 더는 찾을 수 없을 때 나온다. */
const NOT_DONE: StepResult = { ok: false, reason: 'unknown-id' }

/** 프레임들이 돌려준 결과를 시킨 일의 순서대로 모은다. count는 시킨 일의 개수다. */
export function readResults(frames: unknown[], count: number): StepResult[] {
  const results: StepResult[] = Array.from({ length: count }, () => NOT_DONE)
  for (const frame of frames) {
    const parsed = actSchema.safeParse(frame)
    if (!parsed.success) continue
    for (const { index, result } of parsed.data.results) {
      if (index < count) results[index] = result
    }
  }
  return results
}
