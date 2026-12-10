import data from './collected.json'
import { isClosed } from './deadline.ts'
import type { Posting } from './posting.ts'

/**
 * Claude가 사람인, 잡코리아, 링커리어에서 미리 찾아 둔 실제 인턴 공고.
 *
 * Claude Code 세션이 scripts/collect-postings.py로 모아 collected.json에 적어 둔 것이다.
 * 공고 찾기(liveCollect.ts)가 세 사이트를 모두 받지 못했을 때 여기서 분야에 맞는 공고를 고른다.
 * 공고의 양식 항목은 채용 사이트에 나와 있지 않아 비어 있다.
 */
const collected: Array<Posting & { category: string }> = data.postings

/** 공고를 모은 날(YYYY-MM-DD). 그 뒤에 올라오거나 바뀐 공고는 들어 있지 않다. */
export const COLLECTED_AT: string = data.collectedAt

/** 찾아 둔 분야. 모은 순서대로 한 번씩만 나온다. */
export const COLLECTED_CATEGORIES: string[] = [...new Set(collected.map((posting) => posting.category))]

/** 찾아 둔 공고 가운데 오늘도 지원할 수 있는 공고의 수 */
export function countCollected(today: Date): number {
  return collected.filter((posting) => !isClosed(posting.deadline, today)).length
}

/**
 * 적은 분야에 맞는 공고를 찾아 둔 공고에서 고른다. 마감이 지난 공고는 뺀다.
 *
 * 분야 이름이 적은 말에 들어 있거나("백엔드 개발" → 개발) 적은 말이 분야 이름에 들어 있으면("경영" → 경영지원)
 * 그 분야의 공고를 모두 고르고, 적은 낱말이 제목이나 회사 이름에 모두 들어 있는 공고도 고른다.
 * 띄어쓰기와 영문 대소문자는 가리지 않는다. 제목이나 회사 이름까지 맞는 공고가 앞에 온다.
 */
export function findCollected(query: string, today: Date): Posting[] {
  const words = query.toLowerCase().split(/[\s,]+/).filter(Boolean)
  if (words.length === 0) return []
  const joined = words.join('')

  const named: Posting[] = []
  const inCategory: Posting[] = []
  for (const { category, ...posting } of collected) {
    if (isClosed(posting.deadline, today)) continue
    const text = `${posting.title} ${posting.company}`.toLowerCase()
    const name = category.replace(/\s/g, '').toLowerCase()
    if (words.every((word) => text.includes(word))) named.push(posting)
    else if (joined.includes(name) || name.includes(joined)) inCategory.push(posting)
  }
  return [...named, ...inCategory]
}
