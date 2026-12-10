import { describe, expect, it } from 'vitest'
import { CollectError, collectPostings, RELAY } from './liveCollect.ts'

// 페이지 조각의 회사와 공고는 모두 가상의 값이다.
const TODAY = new Date(2026, 11, 10)

const SARAMIN_PAGE = [
  'Markdown Content:',
  '## [가상패션 **마케팅 인턴** 채용](https://www.saramin.co.kr/zf_user/jobs/relay/view?view_type=search&rec_idx=50000001&location=ts "가상패션 마케팅 인턴 채용")',
  '',
  '~ 12/31(목)',
  '',
  '**[(주)가상패션](https://www.saramin.co.kr/zf_user/company-info/view?csn=abc123)**',
  '',
].join('\n')

const JOBKOREA_ITEMS = [
  {
    id: '40000001',
    title: '[가상뷰티] 글로벌 마케팅 인턴',
    postingCompanyName: '㈜가상뷰티',
    applicationPeriod: { start: '2026-11-26T00:00:00+09:00', end: '2026-12-26T23:00:00+09:00' },
  },
]
const JOBKOREA_PAGE = `<script>self.__next_f.push([1,${JSON.stringify(`10:{"content":${JSON.stringify(JOBKOREA_ITEMS)}}`)}])</script>`

function linkareerPage(id: string, title: string): string {
  const state = {
    [`Activity:${id}`]: {
      id,
      title,
      organizationName: `가상기관 ${id}`,
      jobTypes: ['INTERN'],
      recruitType: 'NORMAL',
      recruitCloseAt: Date.UTC(2026, 11, 20, 14, 59, 59, 999),
      categories: [],
    },
  }
  const data = { props: { pageProps: { __APOLLO_STATE__: state } } }
  return `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`
}

interface Call {
  url: string
  headers: Record<string, string>
}

type Answer = string | number | Error

/** 사이트의 답. 배열이면 요청마다 차례로 하나씩 쓰고, 다 쓰면 마지막 것을 계속 쓴다. */
type Answers = Answer | Answer[]

/** 중계 서비스를 흉내 낸다. answer가 숫자면 그 상태 코드의 오류를, Error면 연결 실패를 돌려준다. */
function relay(answers: { saramin?: Answers; jobkorea?: Answers; linkareer?: Answers } = {}) {
  const calls: Call[] = []
  const next = (given: Answers | undefined, fallback: string): Answer => {
    if (!Array.isArray(given)) return given ?? fallback
    return given.length > 1 ? given.shift()! : given[0]
  }
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    calls.push({ url, headers: { ...(init?.headers as Record<string, string> | undefined) } })
    init?.signal?.throwIfAborted()

    const target = url.slice(RELAY.length)
    let answer: Answer
    if (target.startsWith('https://www.saramin.co.kr/')) answer = next(answers.saramin, SARAMIN_PAGE)
    else if (target.startsWith('https://www.jobkorea.co.kr/')) answer = next(answers.jobkorea, JOBKOREA_PAGE)
    else if (target.endsWith('page=1')) answer = next(answers.linkareer, linkareerPage('300001', '그로스 마케팅 인턴'))
    else answer = next(answers.linkareer, linkareerPage('300002', '퍼포먼스 마케팅 인턴'))

    if (answer instanceof Error) throw answer
    if (typeof answer === 'number') return new Response('{"data":null}', { status: answer })
    return new Response(answer)
  }) as typeof globalThis.fetch
  return { fetch, calls }
}

describe('collectPostings', () => {
  it('세 사이트의 페이지를 중계 서비스를 거쳐 받아 공고를 모은다', async () => {
    const { fetch, calls } = relay()

    const result = await collectPostings({ category: '마케팅', today: TODAY, fetch })

    expect(result.errors).toEqual([])
    expect(result.postings).toEqual([
      {
        url: 'https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=50000001',
        company: '(주)가상패션',
        title: '가상패션 마케팅 인턴 채용',
        deadline: '2026-12-31',
        fields: [],
      },
      {
        url: 'https://www.jobkorea.co.kr/Recruit/GI_Read/40000001',
        company: '㈜가상뷰티',
        title: '[가상뷰티] 글로벌 마케팅 인턴',
        deadline: '2026-12-26',
        fields: [],
      },
      {
        url: 'https://linkareer.com/activity/300001',
        company: '가상기관 300001',
        title: '그로스 마케팅 인턴',
        deadline: '2026-12-20',
        fields: [],
      },
      {
        url: 'https://linkareer.com/activity/300002',
        company: '가상기관 300002',
        title: '퍼포먼스 마케팅 인턴',
        deadline: '2026-12-20',
        fields: [],
      },
    ])
    expect(calls.map((call) => call.url).toSorted()).toEqual(
      [
        `${RELAY}https://www.saramin.co.kr/zf_user/search/recruit?searchType=search&searchword=%EB%A7%88%EC%BC%80%ED%8C%85%20%EC%9D%B8%ED%84%B4`,
        `${RELAY}https://www.jobkorea.co.kr/Search/?stext=%EB%A7%88%EC%BC%80%ED%8C%85%20%EC%9D%B8%ED%84%B4`,
        `${RELAY}https://linkareer.com/list/intern?page=1`,
        `${RELAY}https://linkareer.com/list/intern?page=2`,
      ].toSorted(),
    )
  })

  it('사람인은 글로 바꾼 것을, 잡코리아와 링커리어는 HTML 그대로를 달라고 한다', async () => {
    const { fetch, calls } = relay()

    await collectPostings({ category: '마케팅', today: TODAY, fetch })

    for (const call of calls) {
      const wanted = call.url.includes('saramin.co.kr') ? {} : { 'X-Return-Format': 'html' }
      expect(call.headers, call.url).toEqual(wanted)
    }
  })

  it('분야 말고는 아무것도 보내지 않는다', async () => {
    const { fetch, calls } = relay()

    await collectPostings({ category: '마케팅', today: TODAY, fetch })

    for (const call of calls) {
      const target = new URL(call.url.slice(RELAY.length))
      expect([...target.searchParams.keys()].toSorted(), call.url).toEqual(
        target.hostname === 'www.saramin.co.kr' ? ['searchType', 'searchword'] : target.hostname === 'linkareer.com' ? ['page'] : ['stext'],
      )
    }
  })

  it('사이트를 다 받을 때마다 받은 사이트를 알려 준다', async () => {
    const { fetch } = relay()
    const seen: string[][] = []

    await collectPostings({ category: '마케팅', today: TODAY, fetch, onProgress: (done) => seen.push(done) })

    expect(seen).toHaveLength(3)
    expect(seen[2].toSorted()).toEqual(['링커리어', '사람인', '잡코리아'])
  })

  it('한 사이트를 받지 못해도 나머지에서 모으고, 받지 못한 사이트를 알려 준다', async () => {
    const { fetch } = relay({ saramin: 422 })

    const result = await collectPostings({ category: '마케팅', today: TODAY, fetch })

    expect(result.postings.map((posting) => posting.url)).toEqual([
      'https://www.jobkorea.co.kr/Recruit/GI_Read/40000001',
      'https://linkareer.com/activity/300001',
      'https://linkareer.com/activity/300002',
    ])
    expect(result.errors).toEqual(['사람인에서는 공고를 받아 오지 못했습니다 (중계 서비스가 그 사이트의 페이지를 받지 못했습니다).'])
  })

  it('중계 서비스가 페이지를 놓치면 한 번 더 해 본다', async () => {
    const { fetch, calls } = relay({ saramin: [422, SARAMIN_PAGE], jobkorea: [503, JOBKOREA_PAGE] })

    const result = await collectPostings({ category: '마케팅', today: TODAY, fetch })

    expect(result.errors).toEqual([])
    expect(result.postings).toHaveLength(4)
    expect(calls).toHaveLength(6)
  })

  it('요청이 너무 많다는 답에는 다시 해 보지 않는다', async () => {
    const { fetch, calls } = relay({ saramin: 429 })

    await collectPostings({ category: '마케팅', today: TODAY, fetch })

    expect(calls.filter((call) => call.url.includes('saramin.co.kr'))).toHaveLength(1)
  })

  it('받은 페이지에서 공고를 읽지 못한 사이트도 알려 준다', async () => {
    const { fetch } = relay({ jobkorea: '<html><body>점검 중입니다</body></html>' })

    const result = await collectPostings({ category: '마케팅', today: TODAY, fetch })

    expect(result.postings).toHaveLength(3)
    expect(result.errors).toEqual(['잡코리아에서 받은 페이지에 읽을 수 있는 공고가 없었습니다.'])
  })

  it('요청이 너무 많다고 하면 잠시 뒤에 다시 하라고 알려 준다', async () => {
    const { fetch } = relay({ linkareer: 429 })

    const result = await collectPostings({ category: '마케팅', today: TODAY, fetch })

    expect(result.errors).toEqual([
      '링커리어에서는 공고를 받아 오지 못했습니다 (중계 서비스가 1분에 받는 요청 수를 넘었습니다. 1분 뒤에 다시 해 주세요).',
    ])
  })

  it('세 사이트를 모두 받지 못하면 이유를 담아 던진다', async () => {
    const down = new TypeError('Failed to fetch')
    const { fetch } = relay({ saramin: down, jobkorea: down, linkareer: down })

    const failed = collectPostings({ category: '마케팅', today: TODAY, fetch })

    await expect(failed).rejects.toBeInstanceOf(CollectError)
    await expect(failed).rejects.toThrow('중계 서비스에 연결하지 못했습니다')
  })

  it('분야에 맞는 공고가 없으면 빈 목록을 돌려준다', async () => {
    const { fetch } = relay()

    const result = await collectPostings({ category: '회계', today: TODAY, fetch })

    expect(result).toEqual({ postings: [], errors: [] })
  })

  it('이미 중단했으면 요청을 보내지 않는다', async () => {
    const { fetch, calls } = relay()
    const controller = new AbortController()
    controller.abort()

    const stopped = collectPostings({ category: '마케팅', today: TODAY, fetch, signal: controller.signal })

    await expect(stopped).rejects.toMatchObject({ name: 'AbortError' })
    expect(calls).toEqual([])
  })

  it('받는 도중에 중단하면 요청을 끊고 중단으로 끝난다', async () => {
    const controller = new AbortController()
    let cut = 0
    // 중단할 때까지 답하지 않는 중계 서비스
    const fetch = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          cut += 1
          reject(new DOMException('aborted', 'AbortError'))
        })
      })) as typeof globalThis.fetch

    const stopped = collectPostings({ category: '마케팅', today: TODAY, fetch, signal: controller.signal })
    controller.abort()

    await expect(stopped).rejects.toMatchObject({ name: 'AbortError' })
    expect(cut).toBe(4)
  })
})
