import type { ImportResult } from './importPostings.ts'

/** 공고를 가져오는 채용 사이트. 자동으로 찾기는 여기에 올라온 공고만 저장한다. */
export const SOURCES = [
  { name: '사람인', domain: 'saramin.co.kr' },
  { name: '잡코리아', domain: 'jobkorea.co.kr' },
  { name: '링커리어', domain: 'linkareer.com' },
]

/** 화면과 안내 문장에 쓰는 사이트 이름 나열. "사람인, 잡코리아, 링커리어" */
export const SOURCE_NAMES = SOURCES.map((source) => source.name).join(', ')

/**
 * 공고 주소가 어느 채용 사이트의 것인지 이름으로 알려 준다. 세 사이트가 아니면 undefined.
 * www나 m 같은 하위 주소도 같은 사이트로 본다.
 */
export function sourceName(url: string): string | undefined {
  const host = hostOf(url)
  return SOURCES.find(({ domain }) => host === domain || host?.endsWith(`.${domain}`))?.name
}

/**
 * 찾은 공고 가운데 세 사이트에 올라온 것만 남긴다.
 * 나머지는 저장하지 않고, 사용자에게 보여 줄 이유를 errors에 더한다.
 */
export function keepFromSources(result: ImportResult): ImportResult {
  const errors = [...result.errors]
  const postings = result.postings.filter((posting) => {
    if (sourceName(posting.url) !== undefined) return true
    errors.push(
      `${posting.company} 공고: ${SOURCE_NAMES}에 올라온 공고가 아니어서 저장하지 않았습니다 (${hostOf(posting.url) ?? posting.url})`,
    )
    return false
  })
  return { postings, errors }
}

function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return undefined
  }
}
