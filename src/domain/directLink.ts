import { postingSchema, type Posting } from './posting.ts'
import { sourceName } from './sources.ts'

/**
 * 링크로 바로 열기: 사용자가 직접 넣은 링크를 공고 하나로 만든다.
 *
 * 찾은 공고가 아니어도 지원하기 화면에서 열 수 있게 하려는 것이다. 회사, 제목, 마감일은 알 수 없으므로
 * 지어내지 않는다. 회사 자리에는 사이트 이름을, 제목 자리에는 사용자가 적은 이름이나 링크의 뒷부분을 둔다.
 */

/** 이름을 적지 않고 넣은 링크의 제목 앞머리 */
export const DIRECT_TITLE = '직접 넣은 링크'

/** 제목에 붙이는 링크 뒷부분의 최대 길이 */
const MAX_TAIL = 48

export type LinkResult = { ok: true; posting: Posting } | { ok: false; problem: string }

const problem = (text: string): LinkResult => ({ ok: false, problem: text })

/**
 * 넣은 글을 열 수 있는 웹 주소로 읽어 공고로 만든다. 열 수 없으면 이유를 돌려준다.
 * - 앞뒤 공백은 떼고, http(s)://를 빼고 적은 주소에는 https://를 붙인다.
 * - 웹 주소(http, https)만 받는다. javascript:, data: 같은 것은 받지 않는다.
 * - 사람인, 잡코리아, 링커리어의 http 주소는 https로 바꾼다. https여야 이 앱 안에 열 수 있다.
 */
export function postingFromLink(input: string, name = ''): LinkResult {
  const text = input.trim()
  if (text === '') return problem('링크를 넣어 주세요.')
  if (/\s/.test(text)) return problem('링크에 빈칸이 들어 있습니다. 주소창의 주소를 그대로 붙여넣어 주세요.')

  // "saramin.co.kr:443/…"처럼 포트를 적은 주소를 다른 종류의 주소로 잘못 보지 않도록, 쌍점 뒤가 숫자가 아닐 때만 종류로 본다.
  const hasWebScheme = /^https?:\/\//i.test(text)
  if (!hasWebScheme && /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text)) {
    return problem('http나 https로 시작하는 웹 주소만 열 수 있습니다.')
  }

  let url: URL
  try {
    url = new URL(hasWebScheme ? text : `https://${text}`)
  } catch {
    return problem('링크를 알아볼 수 없습니다. 주소창의 주소를 그대로 붙여넣어 주세요.')
  }
  if (url.username !== '' || url.password !== '') return problem('아이디나 비밀번호가 들어 있는 링크는 열지 않습니다.')
  if (!url.hostname.includes('.')) {
    return problem('링크를 알아볼 수 없습니다. 사이트 주소까지 들어 있는지 확인해 주세요.')
  }

  const site = sourceName(url.href)
  if (site !== undefined && url.protocol === 'http:') url.protocol = 'https:'

  const tail = `${url.pathname}${url.search}`
  const shortTail = tail.length > MAX_TAIL ? `${tail.slice(0, MAX_TAIL)}…` : tail
  const parsed = postingSchema.safeParse({
    url: url.href,
    company: site ?? url.hostname.toLowerCase().replace(/^www\./, ''),
    title: name.trim() || (tail === '/' ? DIRECT_TITLE : `${DIRECT_TITLE} ${shortTail}`),
    deadline: null,
    fields: [],
  })
  if (!parsed.success) return problem('링크를 알아볼 수 없습니다. 주소창의 주소를 그대로 붙여넣어 주세요.')
  return { ok: true, posting: parsed.data }
}
