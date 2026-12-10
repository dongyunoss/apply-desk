import type { ImportResult } from './importPostings.ts'

/** 공고를 가져오는 채용 사이트. 자동으로 찾기는 여기에 올라온 공고만 저장한다. */
export const SOURCES = [
  { name: '사람인', domain: 'saramin.co.kr' },
  { name: '잡코리아', domain: 'jobkorea.co.kr' },
  { name: '링커리어', domain: 'linkareer.com' },
]

/** 화면과 안내 문장에 쓰는 사이트 이름 나열. "사람인, 잡코리아, 링커리어" */
export const SOURCE_NAMES = SOURCES.map((source) => source.name).join(', ')

/** 웹 검색 결과를 묶을 때 쓰는 사이트 주소 목록. www나 m 같은 하위 주소도 같이 묶인다. */
export const SOURCE_DOMAINS = SOURCES.map((source) => source.domain)

/**
 * 공고 하나가 아니라 여러 공고를 늘어놓은 목록·검색 페이지의 주소 모양.
 * 세 사이트로 묶은 웹 검색에서 실제로 나온 주소(사람인의 직무별 목록, 잡코리아의 검색 결과)를 보고 적었다.
 */
const LISTING_PATHS = [/^\/job-industry\//, /^\/zf_user\/jobs\/list\//, /^\/zf_user\/search/, /^\/search/]

/**
 * 공고 주소가 어느 채용 사이트의 것인지 이름으로 알려 준다. 세 사이트가 아니면 undefined.
 * www나 m 같은 하위 주소도 같은 사이트로 본다.
 */
export function sourceName(url: string): string | undefined {
  const host = hostOf(url)
  return SOURCES.find(({ domain }) => host === domain || host?.endsWith(`.${domain}`))?.name
}

/**
 * 공고 페이지를 이 앱 화면 안에 넣어(iframe) 보여 줄 수 있는 주소인지 본다.
 *
 * 세 사이트의 공고 페이지는 다른 사이트의 화면 안에 들어가는 것을 막아 두지 않았다
 * (2026-12-10에 X-Frame-Options와 frame-ancestors가 없는 것, 실제로 열리는 것을 확인).
 * 다른 사이트는 확인하지 못했으므로 넣지 않는다. 이 앱이 https로 열리므로 http 주소도 넣을 수 없다.
 */
export function canEmbed(url: string): boolean {
  return parse(url)?.protocol === 'https:' && sourceName(url) !== undefined
}

/**
 * 주소가 공고 하나의 페이지가 아니라 목록·검색 페이지인지 본다.
 * 그런 주소로 저장하면 지원하기를 눌러도 공고가 아닌 검색 화면이 열리고, 주소가 같은 공고끼리 덮어쓰게 된다.
 * 알아 둔 모양만 거르므로, 모르는 모양의 주소는 공고로 본다.
 */
export function isListingPage(url: string): boolean {
  const parsed = parse(url)
  if (parsed === undefined) return false
  // 사람인은 공고 번호(rec_idx)가 붙어 있으면 어느 경로든 공고 하나의 페이지다.
  if (parsed.searchParams.has('rec_idx')) return false
  const path = parsed.pathname.toLowerCase()
  return LISTING_PATHS.some((pattern) => pattern.test(path))
}

/**
 * 찾은 공고 가운데 세 사이트에 올라온 공고 하나하나만 남긴다.
 * 다른 사이트의 공고와 목록·검색 페이지를 주소로 적은 공고는 저장하지 않고,
 * 사용자에게 보여 줄 이유를 errors에 더한다.
 */
export function keepFromSources(result: ImportResult): ImportResult {
  const errors = [...result.errors]
  const postings = result.postings.filter((posting) => {
    if (sourceName(posting.url) === undefined) {
      errors.push(
        `${posting.company} 공고: ${SOURCE_NAMES}에 올라온 공고가 아니어서 저장하지 않았습니다 (${hostOf(posting.url) ?? posting.url})`,
      )
      return false
    }
    if (isListingPage(posting.url)) {
      errors.push(
        `${posting.company} 공고: 공고 하나의 주소가 아니라 목록·검색 페이지의 주소여서 저장하지 않았습니다 (${pageOf(posting.url)})`,
      )
      return false
    }
    return true
  })
  return { postings, errors }
}

function parse(url: string): URL | undefined {
  try {
    return new URL(url)
  } catch {
    return undefined
  }
}

function hostOf(url: string): string | undefined {
  return parse(url)?.hostname.toLowerCase()
}

/** 오류 문장에 넣을 주소. 검색어 같은 뒷부분은 떼고 사이트와 경로만 보여 준다. */
function pageOf(url: string): string {
  const parsed = parse(url)
  return parsed === undefined ? url : `${parsed.hostname.toLowerCase()}${parsed.pathname}`
}
