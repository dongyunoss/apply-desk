import { z } from 'zod'
import { postingSchema, type Posting } from './posting.ts'

// 검증 오류 문장을 사용자에게 그대로 보여 주므로 한국어로 받는다.
z.config(z.locales.ko())

export interface ImportResult {
  postings: Posting[]
  /** 사용자에게 그대로 보여 줄 오류 문장 */
  errors: string[]
}

/**
 * 에이전트가 내놓은 글에서 공고를 꺼낸다.
 *
 * 에이전트는 JSON 앞뒤에 설명이나 코드 블록 표시를 붙이곤 하므로 그런 글도 받는다.
 * 규격에 맞는 공고만 돌려주고, 맞지 않는 공고는 이유를 errors에 담는다.
 * 같은 주소가 여러 번 나오면 마지막 것을 쓴다.
 */
export function parsePostingsText(text: string): ImportResult {
  const data = extractJson(text)
  if (data === undefined) {
    return { postings: [], errors: ['JSON을 찾지 못했습니다. 에이전트가 준 결과를 그대로 붙여넣어 주세요.'] }
  }

  const items: unknown[] = Array.isArray(data) ? data : [data]
  const byUrl = new Map<string, Posting>()
  const errors: string[] = []

  items.forEach((item, index) => {
    const result = postingSchema.safeParse(item)
    if (result.success) {
      byUrl.set(result.data.url, result.data)
      return
    }
    for (const issue of result.error.issues) {
      errors.push(`${index + 1}번째 공고${nameOf(item)}: ${formatPath(issue.path)} ${issue.message}`)
    }
  })

  return { postings: [...byUrl.values()], errors }
}

function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1]
  const candidates = [
    text,
    fenced,
    between(text, '[', ']'),
    between(text, '{', '}'),
  ]
  for (const candidate of candidates) {
    if (!candidate?.trim()) continue
    try {
      return JSON.parse(candidate)
    } catch {
      // 다음 후보로 넘어간다
    }
  }
  return undefined
}

function between(text: string, open: string, close: string): string | undefined {
  const start = text.indexOf(open)
  const end = text.lastIndexOf(close)
  return start !== -1 && end > start ? text.slice(start, end + 1) : undefined
}

/** 오류 문장에서 어느 공고인지 알아볼 수 있게 회사 이름을 붙인다. */
function nameOf(item: unknown): string {
  const company = (item as { company?: unknown } | null)?.company
  return typeof company === 'string' && company ? ` (${company})` : ''
}

function formatPath(path: PropertyKey[]): string {
  return path
    .map((key, i) => (typeof key === 'number' ? `[${key + 1}]` : `${i > 0 ? '.' : ''}${String(key)}`))
    .join('')
}
