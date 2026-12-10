import {
  jobkoreaSearchUrl,
  linkareerListUrl,
  pickListings,
  readJobkorea,
  readLinkareer,
  readSaramin,
  saraminSearchUrl,
  searchWord,
  type Listing,
} from './domain/liveListings.ts'
import { postingSchema, type Posting } from './domain/posting.ts'

/**
 * 채용 사이트의 페이지를 대신 받아 주는 중계 서비스(Jina AI의 Reader).
 * 세 사이트는 다른 주소의 웹페이지가 자기 페이지를 읽는 것을 허용하지 않아서(CORS), 브라우저가 바로 받아 올 수 없다.
 * 이 서비스는 주소 뒤에 받을 페이지의 주소를 붙여 요청하면 그 페이지를 받아서 돌려준다. 키 없이 1분에 20번까지 쓸 수 있다.
 */
export const RELAY = 'https://r.jina.ai/'

/** 한 사이트를 기다리는 시간. 사람인은 중계 서비스가 브라우저로 열어 글로 바꾸느라 10초 넘게 걸린다. */
const TIMEOUT_MS = 45_000

/** html: 받은 HTML 그대로, text: 화면에 보이는 내용을 글(마크다운)로 바꾼 것 */
type Format = 'html' | 'text'

interface Site {
  name: string
  pages: (word: string) => Array<{ url: string; format: Format }>
  read: (body: string, today: Date) => Listing[]
}

/**
 * 사이트마다 받을 페이지와 읽는 방법.
 * 사람인은 중계 서비스가 HTML 그대로는 받아 오지 못해서(시간 초과) 글로 바꾼 것을 받는다.
 */
const SITES: Site[] = [
  { name: '사람인', pages: (word) => [{ url: saraminSearchUrl(word), format: 'text' }], read: readSaramin },
  { name: '잡코리아', pages: (word) => [{ url: jobkoreaSearchUrl(word), format: 'html' }], read: readJobkorea },
  {
    name: '링커리어',
    pages: () => [1, 2].map((page) => ({ url: linkareerListUrl(page), format: 'html' as const })),
    read: readLinkareer,
  },
]

export interface CollectRequest {
  category: string
  today: Date
  /** 사용자가 중단을 누르면 요청을 끊는다. */
  signal?: AbortSignal
  /** 사이트 하나를 다 받을 때마다, 지금까지 받은 사이트의 이름을 알려 준다. */
  onProgress?: (done: string[]) => void
  /** 테스트에서 네트워크 대신 쓸 fetch */
  fetch?: typeof globalThis.fetch
}

export interface CollectResult {
  postings: Posting[]
  /** 받지 못했거나 공고를 읽지 못한 사이트. 사용자에게 그대로 보여 주는 문장이다. */
  errors: string[]
}

/** 어느 사이트에서도 받지 못한 이유. message는 사용자에게 그대로 보여 주는 문장이다. */
export class CollectError extends Error {}

/**
 * 분야에 맞는 인턴 공고를 사람인, 잡코리아, 링커리어에서 지금 모은다.
 * 사이트마다 검색·목록 페이지를 한두 장 받아 읽으므로 한 번에 요청 네 번이 나간다.
 * 한두 사이트가 안 되어도 나머지에서 모은 공고를 돌려주고, 세 사이트가 모두 안 되면 CollectError를 던진다.
 *
 * 밖으로 보내는 것은 분야를 넣어 만든 검색 주소뿐이다. 중계 서비스를 거쳐 채용 사이트로 간다.
 * 내 정보와 답안은 보내지 않는다.
 */
export async function collectPostings(request: CollectRequest): Promise<CollectResult> {
  const { category, today, signal, onProgress } = request
  const word = searchWord(category)
  const done: string[] = []

  const results = await Promise.allSettled(
    SITES.map(async (site) => {
      const bodies = await Promise.all(site.pages(word).map((page) => receive(page.url, page.format, request)))
      done.push(site.name)
      onProgress?.([...done])
      return bodies.flatMap((body) => site.read(body, today))
    }),
  )
  signal?.throwIfAborted()

  const errors: string[] = []
  const sites = results.map((result, index) => {
    const { name } = SITES[index]
    if (result.status === 'rejected') {
      errors.push(`${name}에서는 공고를 받아 오지 못했습니다 (${reasonOf(result.reason)}).`)
      return []
    }
    if (result.value.length === 0) {
      errors.push(`${name}에서 받은 페이지에 읽을 수 있는 공고가 없었습니다.`)
    }
    return result.value
  })
  if (results.every((result) => result.status === 'rejected')) {
    throw new CollectError(reasonOf((results[0] as PromiseRejectedResult).reason))
  }

  // 웹에서 받은 내용이므로 공고 규격에 맞는 것만 돌려준다.
  const postings = pickListings(category, sites, today).flatMap((posting) => {
    const checked = postingSchema.safeParse(posting)
    return checked.success ? [checked.data] : []
  })
  return { postings, errors }
}

/**
 * 중계 서비스를 거쳐 페이지 하나를 받는다.
 * 중계 서비스가 사이트의 페이지를 받다가 놓치는 일이 가끔 있어서(422, 5xx), 그때는 한 번만 더 해 본다.
 */
async function receive(url: string, format: Format, request: CollectRequest): Promise<string> {
  try {
    return await receiveOnce(url, format, request)
  } catch (error) {
    if (!(error instanceof Refused) || (error.status !== 422 && error.status < 500)) throw error
    return receiveOnce(url, format, request)
  }
}

async function receiveOnce(url: string, format: Format, request: CollectRequest): Promise<string> {
  const { signal, fetch = globalThis.fetch } = request
  signal?.throwIfAborted()
  const waiting = new AbortController()
  const stop = () => waiting.abort()
  const timer = setTimeout(stop, TIMEOUT_MS)
  signal?.addEventListener('abort', stop)
  try {
    const response = await fetch(`${RELAY}${url}`, {
      headers: format === 'html' ? { 'X-Return-Format': 'html' } : undefined,
      signal: waiting.signal,
    })
    if (!response.ok) throw new Refused(response.status)
    return await response.text()
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
  }
}

/** 중계 서비스가 페이지 대신 오류를 돌려준 경우 */
class Refused extends Error {
  readonly status: number

  constructor(status: number) {
    super(`중계 서비스 응답 ${status}`)
    this.status = status
  }
}

function reasonOf(error: unknown): string {
  if (error instanceof Refused) {
    if (error.status === 429) return '중계 서비스가 1분에 받는 요청 수를 넘었습니다. 1분 뒤에 다시 해 주세요'
    if (error.status === 422) return '중계 서비스가 그 사이트의 페이지를 받지 못했습니다'
    return `중계 서비스가 오류를 돌려주었습니다, ${error.status}`
  }
  if (error instanceof DOMException && error.name === 'AbortError') return '기다리는 시간을 넘겼습니다'
  return '중계 서비스에 연결하지 못했습니다'
}
