import { describe, expect, it } from 'vitest'
import { buildSearchPrompt } from './domain/searchPrompt.ts'
import { echoable, searchPostings, SearchError, SEARCH_MODEL, type SearchProgress } from './postingSearch.ts'

const TODAY = new Date(2026, 11, 9)
const POSTING = {
  url: 'https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1',
  company: '가상회사',
  title: '마케팅 인턴',
  deadline: '2026-12-31',
  fields: [{ label: '지원동기', type: 'long', maxLength: 500 }],
}
const ANSWER = '```json\n' + JSON.stringify([POSTING]) + '\n```'

type Block = Record<string, unknown> & { type: string }

interface Reply {
  blocks: Block[]
  stopReason?: string
  container?: { id: string; expires_at: string }
}

/** Claude API가 스트리밍으로 보내는 답을 흉내 낸다. */
function reply({ blocks, stopReason = 'end_turn', container }: Reply): Response {
  const events: object[] = [
    {
      type: 'message_start',
      message: {
        id: 'msg_test',
        type: 'message',
        role: 'assistant',
        model: SEARCH_MODEL,
        content: [],
        container: null,
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 0 },
      },
    },
  ]
  blocks.forEach((block, index) => {
    if (block.type === 'text') {
      events.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
      events.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text } })
    } else {
      events.push({ type: 'content_block_start', index, content_block: block })
    }
    events.push({ type: 'content_block_stop', index })
  })
  events.push({
    type: 'message_delta',
    delta: { stop_reason: stopReason, stop_sequence: null, ...(container && { container }) },
    usage: { output_tokens: 20 },
  })
  events.push({ type: 'message_stop' })
  return sse(events)
}

function sse(events: object[]): Response {
  const body = events
    .map((event) => `event: ${(event as { type: string }).type}\ndata: ${JSON.stringify(event)}\n\n`)
    .join('')
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}

function apiError(status: number, type: string, message: string): Response {
  return new Response(JSON.stringify({ type: 'error', error: { type, message } }), {
    status,
    // SDK가 같은 요청을 다시 보내며 기다리지 않게 한다.
    headers: { 'content-type': 'application/json', 'x-should-retry': 'false' },
  })
}

interface Call {
  url: string
  headers: Headers
  body: Record<string, any>
}

/** 정해 둔 답을 차례로 돌려주고, 받은 요청을 적어 두는 가짜 fetch */
function fakeFetch(...replies: Array<Response | (() => Response | Promise<Response>)>) {
  const calls: Call[] = []
  const fetch: typeof globalThis.fetch = async (input, init) => {
    calls.push({
      url: String(input),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)),
    })
    const next = replies[calls.length - 1]
    if (next === undefined) throw new Error('준비한 답보다 요청이 많습니다')
    return typeof next === 'function' ? next() : next
  }
  return { fetch, calls }
}

const search = (fetch: typeof globalThis.fetch, extra: object = {}) =>
  searchPostings({ apiKey: 'test-key', category: ' 마케팅 ', today: TODAY, fetch, ...extra })

const webSearch = (id: string): Block[] => [
  { type: 'server_tool_use', id, name: 'web_search', input: { query: '마케팅 인턴' } },
  { type: 'web_search_tool_result', tool_use_id: id, content: [] },
]
const webFetch = (id: string): Block[] => [
  { type: 'server_tool_use', id, name: 'web_fetch', input: { url: POSTING.url } },
  { type: 'web_fetch_tool_result', tool_use_id: id, content: { type: 'web_fetch_result', url: POSTING.url } },
]

describe('searchPostings', () => {
  it('분야와 오늘 날짜를 담아 웹 검색과 페이지 열기 도구를 쓰게 요청한다', async () => {
    const { fetch, calls } = fakeFetch(reply({ blocks: [{ type: 'text', text: ANSWER }] }))

    await search(fetch)

    expect(calls).toHaveLength(1)
    const { url, headers, body } = calls[0]
    expect(url).toBe('https://api.anthropic.com/v1/messages')
    expect(headers.get('authorization')).toBe('Bearer test-key')
    expect(headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01')
    expect(body.model).toBe('claude-opus-5-5')
    expect(body.stream).toBe(true)
    expect(body.fallbacks).toBe('default')
    expect(body.output_config).toEqual({ effort: 'medium' })
    expect(body.tools.map((tool: { type: string }) => tool.type)).toEqual([
      'web_search_20260318',
      'web_fetch_20260318',
    ])
    expect(body.tools.map((tool: { max_uses: number }) => tool.max_uses)).toEqual([5, 10])
    // 웹 검색만 세 사이트로 묶는다.
    expect(body.tools[0].allowed_domains).toEqual(['saramin.co.kr', 'jobkorea.co.kr', 'linkareer.com'])
    expect(body.tools[1]).not.toHaveProperty('allowed_domains')
    expect(body.messages).toHaveLength(1)
    expect(body.messages[0].content).toContain('분야: 마케팅\n')
    expect(body.messages[0].content).toContain('오늘 날짜는 2026-12-09입니다')
  })

  it('요청에는 정해진 항목만 들어가고, 사용자가 적은 것은 분야뿐이다', async () => {
    const { fetch, calls } = fakeFetch(reply({ blocks: [{ type: 'text', text: ANSWER }] }))

    await search(fetch)

    expect(Object.keys(calls[0].body).sort()).toEqual(
      ['fallbacks', 'max_tokens', 'messages', 'model', 'output_config', 'stream', 'system', 'tools'],
    )
    expect(calls[0].body.messages).toEqual([{ role: 'user', content: buildSearchPrompt('마케팅', TODAY) }])
  })

  it('Claude가 준 답에서 규격에 맞는 공고를 꺼낸다', async () => {
    const { fetch } = fakeFetch(
      reply({ blocks: [...webSearch('srvtoolu_1'), { type: 'text', text: ANSWER }] }),
    )

    expect(await search(fetch)).toEqual({ postings: [POSTING], errors: [] })
  })

  it('인용 때문에 여러 조각으로 나뉜 글을 이어 붙인다', async () => {
    const half = Math.floor(ANSWER.length / 2)
    const { fetch } = fakeFetch(
      reply({
        blocks: [
          { type: 'text', text: ANSWER.slice(0, half) },
          { type: 'text', text: ANSWER.slice(half) },
        ],
      }),
    )

    expect((await search(fetch)).postings).toEqual([POSTING])
  })

  it('사람인, 잡코리아, 링커리어가 아닌 사이트의 공고는 빼고 이유를 돌려준다', async () => {
    const jobkorea = { ...POSTING, url: 'https://www.jobkorea.co.kr/Recruit/GI_Read/2' }
    const linkareer = { ...POSTING, url: 'https://linkareer.com/activity/3' }
    const other = { ...POSTING, url: 'https://careers.example.com/jobs/4', company: '다른회사' }
    const { fetch } = fakeFetch(reply({ blocks: [{ type: 'text', text: JSON.stringify([POSTING, other, jobkorea, linkareer]) }] }))

    expect(await search(fetch)).toEqual({
      postings: [POSTING, jobkorea, linkareer],
      errors: ['다른회사 공고: 사람인, 잡코리아, 링커리어에 올라온 공고가 아니어서 저장하지 않았습니다 (careers.example.com)'],
    })
  })

  it('규격에 맞지 않는 공고는 이유와 함께 돌려준다', async () => {
    const text = JSON.stringify([POSTING, { ...POSTING, url: 'https://www.jobkorea.co.kr/Recruit/GI_Read/2', title: ' ' }])
    const { fetch } = fakeFetch(reply({ blocks: [{ type: 'text', text }] }))

    expect(await search(fetch)).toEqual({
      postings: [POSTING],
      errors: ['2번째 공고 (가상회사): 공고 제목이 비어 있습니다'],
    })
  })

  it('맞는 공고가 없다는 빈 배열은 오류가 아니다', async () => {
    const { fetch } = fakeFetch(reply({ blocks: [{ type: 'text', text: '```json\n[]\n```' }] }))

    expect(await search(fetch)).toEqual({ postings: [], errors: [] })
  })

  it('웹 검색과 페이지 열기를 할 때마다 진행 상황을 알린다', async () => {
    const { fetch } = fakeFetch(
      reply({
        blocks: [
          ...webSearch('srvtoolu_1'),
          ...webFetch('srvtoolu_2'),
          ...webFetch('srvtoolu_3'),
          { type: 'text', text: ANSWER },
        ],
      }),
    )
    const seen: SearchProgress[] = []

    await search(fetch, { onProgress: (progress: SearchProgress) => seen.push(progress) })

    expect(seen).toEqual([
      { searches: 1, pages: 0 },
      { searches: 1, pages: 1 },
      { searches: 1, pages: 2 },
    ])
  })

  it('답이 중간에 멈추면 받은 내용을 그대로 붙여 이어서 받는다', async () => {
    const paused = webSearch('srvtoolu_1')
    const { fetch, calls } = fakeFetch(
      reply({
        blocks: paused,
        stopReason: 'pause_turn',
        container: { id: 'container_1', expires_at: '2026-12-09T01:00:00Z' },
      }),
      reply({ blocks: [...webFetch('srvtoolu_2'), { type: 'text', text: ANSWER }] }),
    )
    const seen: SearchProgress[] = []

    const result = await search(fetch, { onProgress: (progress: SearchProgress) => seen.push(progress) })

    expect(result.postings).toEqual([POSTING])
    expect(calls).toHaveLength(2)
    expect(calls[0].body.container).toBeUndefined()
    expect(calls[1].body.container).toBe('container_1')
    expect(calls[1].body.messages).toEqual([
      calls[0].body.messages[0],
      { role: 'assistant', content: paused },
    ])
    expect(calls[1].body.tools).toEqual(calls[0].body.tools)
    expect(seen.at(-1)).toEqual({ searches: 1, pages: 1 })
  })

  it('계속 멈추기만 하면 그만두고 알린다', async () => {
    const paused = () => reply({ blocks: webSearch('srvtoolu_1'), stopReason: 'pause_turn' })
    const { fetch, calls } = fakeFetch(paused, paused, paused, paused, paused)

    await expect(search(fetch)).rejects.toThrow('찾는 데 너무 오래 걸려 멈췄습니다')
    expect(calls).toHaveLength(4)
  })

  it.each([
    ['refusal', 'Claude가 이 요청에는 답하지 않았습니다'],
    ['max_tokens', '읽은 내용이 너무 많아 끝까지 정리하지 못했습니다'],
    ['model_context_window_exceeded', '읽은 내용이 너무 많아 끝까지 정리하지 못했습니다'],
  ])('답이 %s로 끝나면 공고를 읽지 않고 이유를 알린다', async (stopReason, message) => {
    const { fetch } = fakeFetch(reply({ blocks: [{ type: 'text', text: ANSWER }], stopReason }))

    await expect(search(fetch)).rejects.toThrow(message)
  })

  it('답에 공고 목록이 없으면 찾지 못했다고 알린다', async () => {
    const { fetch } = fakeFetch(reply({ blocks: [{ type: 'text', text: '조건에 맞는 공고가 보이지 않습니다.' }] }))

    await expect(search(fetch)).rejects.toThrow('공고를 찾지 못했습니다. 분야를 다르게 적어 다시 시도해 주세요.')
  })

  it.each([
    [401, 'authentication_error', 'invalid x-api-key', 'API 키가 맞지 않습니다. 키를 지우고 다시 넣어 주세요.'],
    [402, 'billing_error', 'payment required', 'API 사용 금액(크레딧)이 부족합니다'],
    [400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.', 'API 사용 금액(크레딧)이 부족합니다'],
    [403, 'permission_error', 'forbidden', '이 API 키로는 공고 찾기에 필요한 기능을 쓸 수 없습니다'],
    [429, 'rate_limit_error', 'rate limited', '짧은 시간에 요청이 너무 많았습니다'],
    [529, 'overloaded_error', 'Overloaded', 'Claude API가 지금 혼잡합니다'],
    [500, 'api_error', 'internal error', 'Claude API가 지금 혼잡합니다'],
  ])('API가 %i %s로 답하면 평범한 문장으로 알린다', async (status, type, apiMessage, message) => {
    const { fetch } = fakeFetch(apiError(status, type, apiMessage))

    const error = await search(fetch).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(SearchError)
    expect((error as SearchError).message).toContain(message)
    expect((error as SearchError).message).not.toMatch(/[a-z_]{6,}/)
  })

  it('사이트 목록 때문에 요청이 거절되면 웹 검색을 묶지 않고 한 번 더 묻는다', async () => {
    // 거절하는 문장은 가정한 것이다. 실제 문장이 달라도 domain이라는 말이 들어 있으면 다시 묻는다.
    const { fetch, calls } = fakeFetch(
      apiError(400, 'invalid_request_error', 'tools.0.allowed_domains.0: domain is not accessible'),
      reply({ blocks: [...webSearch('srvtoolu_1'), { type: 'text', text: ANSWER }] }),
    )
    const seen: SearchProgress[] = []

    const result = await search(fetch, { onProgress: (progress: SearchProgress) => seen.push(progress) })

    expect(result.postings).toEqual([POSTING])
    expect(calls).toHaveLength(2)
    expect(calls[1].body.tools[0]).not.toHaveProperty('allowed_domains')
    expect(calls[1].body.messages).toEqual(calls[0].body.messages)
    expect(seen).toEqual([{ searches: 1, pages: 0 }])
  })

  it('묶지 않고 다시 물어도 거절되면 그 이유를 보여 준다', async () => {
    const { fetch, calls } = fakeFetch(
      apiError(400, 'invalid_request_error', 'tools.0.allowed_domains.0: domain is not accessible'),
      apiError(400, 'invalid_request_error', 'tools.0: unknown tool type'),
    )

    await expect(search(fetch)).rejects.toThrow('API가 알려 준 이유: tools.0: unknown tool type')
    expect(calls).toHaveLength(2)
  })

  it('미리 알아 두지 못한 오류는 API가 알려 준 이유를 함께 보여 준다', async () => {
    const { fetch } = fakeFetch(apiError(400, 'invalid_request_error', 'tools.0: unknown tool type'))

    await expect(search(fetch)).rejects.toThrow(
      'Claude API가 요청을 받아들이지 않았습니다 (오류 코드 400). API가 알려 준 이유: tools.0: unknown tool type',
    )
  })

  it('답을 받는 도중에 난 오류도 평범한 문장으로 알린다', async () => {
    const { fetch } = fakeFetch(
      new Response(
        'event: error\ndata: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}\n\n',
        { status: 200, headers: { 'content-type': 'text/event-stream' } },
      ),
    )

    await expect(search(fetch)).rejects.toThrow('Claude API가 지금 혼잡합니다. 잠시 뒤에 다시 시도해 주세요.')
  })

  it('연결하지 못하면 인터넷 연결을 확인하라고 알린다', async () => {
    const offline = () => Promise.reject(new TypeError('Failed to fetch'))
    const { fetch } = fakeFetch(offline, offline, offline)

    await expect(search(fetch)).rejects.toThrow('Claude API에 연결하지 못했습니다')
  }, 20_000)

  it('중단하면 요청을 끊고 중단했다고 알린다', async () => {
    const controller = new AbortController()
    const fetch: typeof globalThis.fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        controller.abort()
      })

    await expect(search(fetch, { signal: controller.signal })).rejects.toThrow('찾기를 중단했습니다.')
  })
})

describe('echoable', () => {
  const thinking = { type: 'thinking', thinking: '', signature: 'sig' }
  const text = { type: 'text', text: '찾는 중', citations: null }
  const fallback = { type: 'fallback', from: { model: 'claude-opus-5-5' }, to: { model: 'claude-opus-4-8' } }
  const [use, result] = webSearch('srvtoolu_1')
  const unanswered = { type: 'server_tool_use', id: 'srvtoolu_2', name: 'web_search', input: {} }
  const as = (blocks: object[]) => blocks as Parameters<typeof echoable>[0]

  it('평소에는 받은 그대로 돌려보낸다', () => {
    const content = as([thinking, use, result, text])

    expect(echoable(content)).toBe(content)
  })

  it('다른 모델로 넘어간 답은 넘어가기 전의 생각과 끝나지 않은 도구 호출을 뺀다', () => {
    const content = as([thinking, use, result, text, unanswered, fallback, thinking, unanswered])

    expect(echoable(content)).toEqual([use, result, text, fallback, thinking, unanswered])
  })
})
