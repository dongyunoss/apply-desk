import { dateAfter, daysUntil, isClosed } from './deadline.ts'
import type { Posting } from './posting.ts'

/**
 * 공고 찾기를 눌렀을 때 세 채용 사이트의 검색·목록 페이지에서 공고를 읽어 내는 규칙.
 *
 * 페이지를 받아 오는 일은 liveCollect.ts가 하고, 여기서는 받은 글에서 공고를 읽고 고르기만 한다.
 * 페이지의 모양은 2026-12-10에 실제로 받아 본 것을 보고 적었다. 사이트가 모양을 바꾸면 읽지 못한다.
 */

/** 검색·목록 페이지에서 읽은 공고 하나. tags는 사이트가 붙여 둔 직무 분류(링커리어만 있다). */
export type Listing = Posting & { tags: string[] }

/** 한 사이트에서 고르는 공고 수 */
export const PER_SITE = 5

/** 사이트 검색에 넣을 말. "마케팅" → "마케팅 인턴" */
export function searchWord(category: string): string {
  const field = category.trim().replace(/\s+/g, ' ')
  return isIntern(field) ? field : `${field} 인턴`
}

export function saraminSearchUrl(word: string): string {
  return `https://www.saramin.co.kr/zf_user/search/recruit?searchType=search&searchword=${encodeURIComponent(word)}`
}

export function jobkoreaSearchUrl(word: string): string {
  return `https://www.jobkorea.co.kr/Search/?stext=${encodeURIComponent(word)}`
}

/** 링커리어의 인턴 목록. 검색어로 거를 수 없어서 최근 공고를 받아 제목과 직무 분류로 거른다. */
export function linkareerListUrl(page: number): string {
  return `https://linkareer.com/list/intern?page=${page}`
}

// ---------- 사람인 ----------

/**
 * 사람인 검색 결과를 글(마크다운)로 바꾼 것에서 공고를 읽는다.
 *
 * 공고마다 "## [제목](공고 주소)" 줄로 시작하고, 그 아래에 마감 표시("~ 12/31(목)", "채용시",
 * "상시채용", "오늘마감", "내일마감")와 "**[회사](회사 정보 주소)**" 줄이 온다.
 * 마감 표시를 읽지 못한 공고는 마감일을 잘못 적게 되므로 뺀다.
 */
export function readSaramin(text: string, today: Date): Listing[] {
  const listings: Listing[] = []
  for (const block of text.split(/\n## \[/).slice(1)) {
    const heading = /^(.*?)\]\(https:\/\/www\.saramin\.co\.kr\/zf_user\/jobs\/relay\/view\?[^)\s]*?rec_idx=(\d{6,})/.exec(block)
    const company = /\*\*\[([^\]\n]+)\]\(https:\/\/www\.saramin\.co\.kr\/zf_user\/company-info\//.exec(block)
    const closing = /^(?:~ ?(\d{1,2})\/(\d{1,2})|(채용시|상시채용|오늘마감|내일마감))/m.exec(block)
    if (!heading || !company || !closing) continue

    const deadline = saraminDeadline(closing, today)
    if (deadline === undefined) continue
    listings.push({
      url: `https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=${heading[2]}`,
      company: plain(company[1]),
      title: plain(heading[1]),
      deadline,
      fields: [],
      tags: [],
    })
  }
  return listings
}

/** 마감 표시를 날짜로 바꾼다. 이미 지난 날짜로 보이면 undefined. */
function saraminDeadline(closing: RegExpExecArray, today: Date): string | null | undefined {
  const [, month, day, word] = closing
  if (word === '채용시' || word === '상시채용') return null
  if (word === '오늘마감') return dateAfter(today, 0)
  if (word === '내일마감') return dateAfter(today, 1)

  // 해가 적혀 있지 않다. 올해 날짜가 한 달 넘게 지났으면 내년으로 보고, 며칠 지난 것이면 마감된 공고로 본다.
  const pad = (value: string) => value.padStart(2, '0')
  const thisYear = `${today.getFullYear()}-${pad(month)}-${pad(day)}`
  const left = daysUntil(thisYear, today)
  if (left >= 0) return thisYear
  return left < -30 ? `${today.getFullYear() + 1}-${pad(month)}-${pad(day)}` : undefined
}

/** 마크다운의 굵게 표시와 문장 부호 앞에 붙은 역슬래시를 떼어 낸다. */
function plain(markdown: string): string {
  return markdown
    .replace(/\*\*/g, '')
    .replace(/\\([\\`*_{}[\]()#+\-.!|~<>])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

// ---------- 잡코리아 ----------

/** 상시 채용 공고는 접수 마감이 2070년처럼 먼 날짜로 적혀 있다. 이만큼 넘게 남았으면 마감일이 없는 것으로 본다. */
const FAR_YEARS = 5

/**
 * 잡코리아 검색 결과 페이지(HTML)에 든 데이터에서 공고를 읽는다.
 *
 * 화면을 그리는 데 쓰는 데이터가 self.__next_f.push([1,"..."]) 조각으로 들어 있고,
 * 그 안의 "content" 배열에 공고마다 id, title, postingCompanyName, applicationPeriod가 있다.
 */
export function readJobkorea(html: string, today: Date): Listing[] {
  const data = pushedPieces(html).map(unquote).join('')

  const listings = new Map<string, Listing>()
  for (const found of data.matchAll(/"content":\[/g)) {
    const items = parseArray(data, found.index + found[0].length - 1)
    for (const item of items) {
      const listing = jobkoreaListing(item, today)
      if (listing) listings.set(listing.url, listing)
    }
  }
  return [...listings.values()]
}

const PUSH = 'self.__next_f.push([1,"'

/** self.__next_f.push([1,"..."])의 따옴표 안쪽 글을 순서대로 꺼낸다. 조각이 수백 KB라 정규식 대신 한 글자씩 읽는다. */
function pushedPieces(html: string): string[] {
  const pieces: string[] = []
  let from = html.indexOf(PUSH)
  while (from !== -1) {
    const start = from + PUSH.length
    let end = start
    while (end < html.length && html[end] !== '"') end += html[end] === '\\' ? 2 : 1
    pieces.push(html.slice(start, end))
    from = html.indexOf(PUSH, end)
  }
  return pieces
}

function jobkoreaListing(item: unknown, today: Date): Listing | undefined {
  if (typeof item !== 'object' || item === null) return undefined
  const { id, title, postingCompanyName, companyName, applicationPeriod } = item as Record<string, unknown>
  const company = str(postingCompanyName) || str(companyName)
  const end = str((applicationPeriod as { end?: unknown } | null | undefined)?.end)
  const closes = /^(\d{4})-\d{2}-\d{2}/.exec(end)
  if (!/^\d+$/.test(str(id)) || !str(title) || !company || !closes) return undefined

  return {
    url: `https://www.jobkorea.co.kr/Recruit/GI_Read/${str(id)}`,
    company,
    title: str(title),
    deadline: Number(closes[1]) - today.getFullYear() >= FAR_YEARS ? null : closes[0],
    fields: [],
    tags: [],
  }
}

/** JS 글자열 안에 적힌 내용을 원래 글로 되돌린다. 되돌리지 못하면 빈 글. */
function unquote(escaped: string): string {
  try {
    return JSON.parse(`"${escaped}"`) as string
  } catch {
    return ''
  }
}

/** text의 start 자리에서 시작하는 JSON 배열을 읽는다. 읽지 못하면 빈 배열. */
function parseArray(text: string, start: number): unknown[] {
  let depth = 0
  let inString = false
  for (let index = start; index < text.length; index += 1) {
    const char = text[index]
    if (inString) {
      if (char === '\\') index += 1
      else if (char === '"') inString = false
    } else if (char === '"') {
      inString = true
    } else if (char === '[' || char === '{') {
      depth += 1
    } else if (char === ']' || char === '}') {
      depth -= 1
      if (depth === 0) {
        try {
          const parsed: unknown = JSON.parse(text.slice(start, index + 1))
          return Array.isArray(parsed) ? parsed : []
        } catch {
          return []
        }
      }
    }
  }
  return []
}

// ---------- 링커리어 ----------

const KST_MS = 9 * 3_600_000

/**
 * 링커리어 인턴 목록 페이지(HTML)에 든 데이터(__NEXT_DATA__)에서 공고를 읽는다.
 * 접수가 끝난 공고는 뺀다. 채용하면 마감하는 공고(ASAP)는 마감일이 따로 없다.
 */
export function readLinkareer(html: string, today: Date): Listing[] {
  const script = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)
  if (!script) return []
  let state: Record<string, Record<string, unknown> | undefined>
  try {
    state = JSON.parse(script[1]).props.pageProps.__APOLLO_STATE__ ?? {}
  } catch {
    return []
  }

  const listings: Listing[] = []
  for (const [key, activity] of Object.entries(state)) {
    if (!key.startsWith('Activity:') || !activity) continue
    const { id, title, organizationName, recruitCloseAt, recruitType, jobTypes, categories } = activity
    if (!/^\d+$/.test(str(id)) || !str(title) || !str(organizationName)) continue
    if (typeof recruitCloseAt !== 'number' || !Array.isArray(jobTypes) || !jobTypes.includes('INTERN')) continue

    const closes = new Date(recruitCloseAt + KST_MS).toISOString().slice(0, 10)
    if (isClosed(closes, today)) continue
    const tags = (Array.isArray(categories) ? categories : [])
      .map((category: { __ref?: string } | null) => str(state[category?.__ref ?? '']?.name))
      .filter((name) => name && name !== '전체')
    listings.push({
      url: `https://linkareer.com/activity/${str(id)}`,
      company: str(organizationName),
      title: str(title),
      deadline: recruitType === 'ASAP' ? null : closes,
      fields: [],
      tags,
    })
  }
  return listings
}

function str(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).replace(/\s+/g, ' ').trim() : ''
}

// ---------- 고르기 ----------

/**
 * 자주 찾는 분야의 제목 규칙. wanted가 제목이나 직무 분류에 있어야 하고, unwanted가 제목에 있으면 뺀다.
 * 이름은 searchPrompt.ts의 CATEGORY_EXAMPLES와 같다. scripts/collect-postings.py에도 같은 규칙이 있다.
 */
const KNOWN: Array<{ name: string; wanted: RegExp; unwanted?: RegExp }> = [
  {
    name: '개발',
    wanted: /개발|엔지니어|developer|engineer|프론트엔드|백엔드/,
    unwanted: /(상품|사업|콘텐츠|콘텐트|제품|영업|시장|브랜드|연구)\s*개발|연구원|세일즈|sales/,
  },
  { name: '데이터분석', wanted: /데이터|data|분석|analyst/ },
  { name: '디자인', wanted: /디자인|디자이너|design/ },
  { name: '마케팅', wanted: /마케팅|마케터|marketing/ },
  { name: '기획', wanted: /기획|전략/ },
  { name: '경영지원', wanted: /경영지원|인사(?!이트)|총무|재무|회계|\bhr\b/ },
]

/**
 * 사이트마다 읽은 공고에서 분야에 맞는 인턴 공고를 고른다. sites는 사이트별 목록이고, 사이트가 보여 준 순서 그대로다.
 *
 * - 제목에 "인턴"(intern)이 있고 마감이 지나지 않은 공고만 고른다.
 * - 자주 찾는 분야(개발, 데이터 분석, 디자인, 마케팅, 기획, 경영지원)를 그대로 적었으면 그 분야의 제목 규칙으로 고르고,
 *   다른 말을 적었으면 적은 낱말 가운데 하나라도 제목이나 직무 분류에 있는 공고를 고른다.
 * - 한 사이트에서 PER_SITE개까지 고른다. 같은 회사의 공고는 먼저 나온 것 하나만 고른다.
 *   여러 사이트에 같이 올라온 공고가 겹쳐 들어가지 않게 하려는 것이다.
 */
export function pickListings(category: string, sites: Listing[][], today: Date): Posting[] {
  const words = category
    .toLowerCase()
    .split(/[\s,]+/)
    .filter((word) => word && !isIntern(word))
  if (words.length === 0) return []
  const joined = words.join('')
  const exact = KNOWN.find((known) => known.name === joined)
  const related = KNOWN.filter((known) => joined.includes(known.name))

  const fits = ({ title, tags }: Listing) => {
    const name = title.toLowerCase()
    const all = `${name} ${tags.join(' ').toLowerCase()}`
    if (related.some((known) => known.unwanted?.test(name))) return false
    return exact ? exact.wanted.test(all) : words.some((word) => all.includes(word))
  }

  const picked: Posting[] = []
  const urls = new Set<string>()
  const companies = new Set<string>()
  for (const listings of sites) {
    let count = 0
    for (const listing of listings) {
      if (count >= PER_SITE) break
      if (!isIntern(listing.title) || isClosed(listing.deadline, today) || !fits(listing)) continue
      const company = sameCompany(listing.company)
      if (urls.has(listing.url) || companies.has(company)) continue
      urls.add(listing.url)
      companies.add(company)
      const { url, company: name, title, deadline, fields } = listing
      picked.push({ url, company: name, title, deadline, fields })
      count += 1
    }
  }
  return picked
}

function isIntern(title: string): boolean {
  return /인턴|intern/i.test(title)
}

/** 사이트마다 다르게 적는 회사 이름을 견줄 수 있게 줄인다. "(주)가나다", "㈜가나다", "가나다 주식회사" → "가나다" */
function sameCompany(name: string): string {
  return name.replace(/\(주\)|㈜|주식회사|\s/g, '').toLowerCase()
}
