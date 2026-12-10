// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { AgentError, readResults, readSnapshots, type AgentPages } from './domain/agentPages.ts'
import { agentItems } from './domain/agentPrompt.ts'
import { agentOnPage, type PageStep } from './domain/pageAgent.ts'
import type { ProfileItem } from './domain/profile.ts'
import { AGENT_MODEL, MAX_STEPS, MAX_TURNS, runFormAgent, type AgentEvent } from './formAgent.ts'
import { streamedReply } from './testing/streamedReply.ts'

/** 내 정보. 모두 가상의 값이다. */
const profile: ProfileItem[] = [
  { id: 'name', label: '성명', type: 'short', value: '김가상' },
  { id: 'phone', label: '연락처', type: 'short', value: '010-1234-5678' },
  { id: 'email', label: '이메일', type: 'short', value: 'gasang@example.com' },
  { id: 'birth', label: '생년월일', type: 'short', value: '2001-07-09' },
]
const { items, values } = agentItems(profile)

/** 채용 사이트의 지원서를 흉내 낸 양식 */
const FORM = `
  <form>
    <table>
      <tr><th>지원자명</th><td><input id="name"></td></tr>
      <tr><th>휴대폰</th><td><input id="p1" maxlength="3">-<input id="p2" maxlength="4">-<input id="p3" maxlength="4"></td></tr>
      <tr><th>E-mail</th><td><input id="mail" value="먼저 적어 둔 메일"></td></tr>
      <tr><th>출생 연도</th><td><select id="year"><option>선택</option><option>2000년</option><option>2001년</option></select></td></tr>
      <tr><th>출생 월</th><td>
        <button type="button" id="open">월 선택</button>
        <input type="hidden" id="month">
        <ul id="months" hidden><li><a href="#">6월</a></li><li><a href="#">7월</a></li></ul>
      </td></tr>
    </table>
    <button type="submit" id="submit">지원서 제출</button>
  </form>
`

const input = (id: string) => document.getElementById(id) as HTMLInputElement

/** 양식을 화면에 놓고, 그 화면을 보고 만지는 손을 만든다. 실제 확장 프로그램이 페이지에서 돌리는 함수를 그대로 쓴다. */
function pagesOn(html: string) {
  document.body.innerHTML = html
  const months = document.getElementById('months')
  document.getElementById('open')?.addEventListener('click', () => months?.removeAttribute('hidden'))
  for (const link of months?.querySelectorAll('a') ?? []) {
    link.addEventListener('click', () => (input('month').value = link.textContent ?? ''))
  }
  const acts: PageStep[][] = []
  const pages: AgentPages = {
    look: async () => readSnapshots([await agentOnPage({ kind: 'look', secrets: Object.values(values) })]),
    act: async (steps) => {
      acts.push(steps)
      return readResults([await agentOnPage({ kind: 'act', steps, values, settleMs: 0 })], steps.length)
    },
  }
  return { pages, acts }
}

type Block = Record<string, unknown> & { type: string }

/** Claude API의 답을 흉내 낸다. */
function reply(content: Block[], stopReason = content.some((block) => block.type === 'tool_use') ? 'tool_use' : 'end_turn') {
  const message = {
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: AGENT_MODEL,
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 20 },
  }
  return new Response(JSON.stringify(message), { status: 200, headers: { 'content-type': 'application/json' } })
}

function apiError(status: number, type: string, message: string): Response {
  return new Response(JSON.stringify({ type: 'error', error: { type, message } }), {
    status,
    // SDK가 같은 요청을 다시 보내며 기다리지 않게 한다.
    headers: { 'content-type': 'application/json', 'x-should-retry': 'false' },
  })
}

const text = (value: string): Block => ({ type: 'text', text: value })
const call = (id: string, name: string, toolInput: object): Block => ({ type: 'tool_use', id, name, input: toolInput })

interface Call {
  url: string
  headers: Headers
  raw: string
  body: Record<string, any>
}

type Answer = Response | ((body: Record<string, any>) => Response)

/** 정해 둔 답을 차례로 돌려주고, 받은 요청을 적어 두는 가짜 fetch */
function fakeFetch(...answers: Answer[]) {
  const calls: Call[] = []
  const fetch: typeof globalThis.fetch = async (url, init) => {
    const raw = String(init?.body)
    const body = JSON.parse(raw)
    calls.push({ url: String(url), headers: new Headers(init?.headers), raw, body })
    const next = answers[calls.length - 1]
    if (next === undefined) throw new Error('준비한 답보다 요청이 많습니다')
    return typeof next === 'function' ? next(body) : next
  }
  return { fetch, calls }
}

/** 처음 보낸 글에서 양식을 꺼내, 이름으로 칸의 id를 찾는 함수를 돌려준다. */
function fieldsIn(body: Record<string, any>) {
  const prompt: string = body.messages[0].content
  const snapshot = JSON.parse(prompt.slice(prompt.indexOf('페이지의 양식\n') + '페이지의 양식\n'.length))
  return {
    snapshot,
    id: (label: string, nth = 0): string => snapshot.fields.filter((field: { label: string }) => field.label === label)[nth].id,
    opener: (label: string): string => snapshot.openers.find((opener: { text: string }) => opener.text === label).id,
  }
}

/** 마지막으로 돌려보낸 도구 결과들 */
const toolResults = (body: Record<string, any>): Array<{ tool_use_id: string; content: string; is_error?: boolean }> =>
  body.messages.at(-1).content

const run = (fetch: typeof globalThis.fetch, pages: AgentPages, extra: object = {}) =>
  runFormAgent({ apiKey: 'test-key', items, pages, fetch, ...extra })

beforeEach(() => {
  document.body.innerHTML = ''
  delete (globalThis as { __applyDeskAgent?: unknown }).__applyDeskAgent
})

describe('runFormAgent: Claude에게 보내는 것', () => {
  it('양식의 생김새와 항목 이름을 보내고, 도구 네 개를 쓰게 한다', async () => {
    const { pages } = pagesOn(FORM)
    const { fetch, calls } = fakeFetch(reply([text('넣을 칸이 없습니다.')]))

    await run(fetch, pages)

    expect(calls).toHaveLength(1)
    const { url, headers, body } = calls[0]
    expect(url).toBe('https://api.anthropic.com/v1/messages')
    expect(headers.get('authorization')).toBe('Bearer test-key')
    expect(body.model).toBe('claude-opus-5-5')
    expect(body.max_tokens).toBe(16000)
    expect(body.output_config).toEqual({ effort: 'medium' })
    expect(body.stream).toBeUndefined()
    expect(body.system).toContain('양식 입력 도우미')
    expect(body.tools.map((tool: { name: string }) => tool.name)).toEqual([
      'fill_fields',
      'click',
      'pick_option',
      'look_again',
    ])
    expect(body.messages).toHaveLength(1)
    expect(body.messages[0].content).toContain('{"name":"생년월일","kind":"date"}')
    const { snapshot } = fieldsIn(body)
    expect(snapshot.fields.map((field: { label: string }) => field.label)).toEqual([
      '지원자명',
      '휴대폰',
      '휴대폰',
      '휴대폰',
      'E-mail',
      '출생 연도',
    ])
    expect(snapshot.openers.map((opener: { text: string }) => opener.text)).toEqual(['월 선택'])
  })

  it('어느 도구도 칸에 넣을 글을 받지 않는다', async () => {
    const { pages } = pagesOn(FORM)
    const { fetch, calls } = fakeFetch(reply([text('끝')]))
    await run(fetch, pages)

    const properties = (tool: { input_schema: { properties: Record<string, any> } }) => tool.input_schema.properties
    const [fill, click, pick, look] = calls[0].body.tools.map(properties)
    expect(Object.keys(fill.fills.items.properties)).toEqual(['field', 'item', 'part'])
    expect(Object.keys(click)).toEqual(['target'])
    expect(Object.keys(pick)).toEqual(['opener', 'item', 'part'])
    expect(Object.keys(look)).toEqual([])
  })

  it('칸을 채우고 선택지를 고르는 동안 보낸 어느 요청에도 내 정보의 내용이 없다', async () => {
    const { pages } = pagesOn(FORM)
    const { fetch, calls } = fakeFetch(
      (body) => {
        const { id, opener } = fieldsIn(body)
        return reply([
          call('t1', 'fill_fields', {
            fills: [
              { field: id('지원자명'), item: '성명', part: 'whole' },
              { field: id('휴대폰', 0), item: '연락처', part: 'phone_1' },
              { field: id('휴대폰', 1), item: '연락처', part: 'phone_2' },
              { field: id('휴대폰', 2), item: '연락처', part: 'phone_3' },
              { field: id('E-mail'), item: '이메일', part: 'whole' },
              { field: id('출생 연도'), item: '생년월일', part: 'year' },
            ],
          }),
          call('t2', 'click', { target: opener('월 선택') }),
        ])
      },
      (body) => reply([call('t3', 'pick_option', { opener: fieldsIn(body).opener('월 선택'), item: '생년월일', part: 'month' })]),
      reply([call('t4', 'look_again', {})]),
      reply([text('성명, 연락처, 생년월일을 넣었습니다. E-mail 칸은 이미 내용이 있어 그대로 두었습니다.')]),
    )

    const outcome = await run(fetch, pages)

    // 페이지에는 내용이 들어갔다.
    expect([input('name').value, input('p1').value, input('p2').value, input('p3').value]).toEqual([
      '김가상',
      '010',
      '1234',
      '5678',
    ])
    expect((document.getElementById('year') as HTMLSelectElement).selectedIndex).toBe(2)
    expect(input('month').value).toBe('7월')
    expect(input('mail').value).toBe('먼저 적어 둔 메일')
    expect(outcome).toEqual({
      filled: ['성명', '연락처', '생년월일'],
      summary: '성명, 연락처, 생년월일을 넣었습니다. E-mail 칸은 이미 내용이 있어 그대로 두었습니다.',
      finished: true,
    })

    // Claude로 나간 요청에는 내용이 없다. 이미 적혀 있던 칸의 내용도 없다.
    expect(calls).toHaveLength(4)
    for (const { raw } of calls) {
      for (const secret of [...Object.values(values), '1234', '5678', 'gasang', '먼저 적어 둔 메일']) {
        expect(raw).not.toContain(secret)
      }
    }
  })
})

describe('runFormAgent: 도구의 결과', () => {
  it('칸마다 됐는지와 안 된 이유만 돌려준다', async () => {
    const { pages } = pagesOn(FORM)
    const { fetch, calls } = fakeFetch(
      (body) => {
        const { id } = fieldsIn(body)
        return reply([
          call('t1', 'fill_fields', {
            fills: [
              { field: id('지원자명'), item: '성명', part: 'whole' },
              { field: id('E-mail'), item: '이메일', part: 'whole' },
              { field: id('휴대폰', 0), item: '연락처', part: 'whole' },
              { field: 'zzzz-1', item: '성명', part: 'whole' },
            ],
          }),
        ])
      },
      reply([text('끝')]),
    )

    await run(fetch, pages)

    const [result] = toolResults(calls[1].body)
    expect(result.tool_use_id).toBe('t1')
    expect(JSON.parse(result.content).map(({ field: _field, ...rest }: { field: string }) => rest)).toEqual([
      { ok: true },
      { ok: false, reason: 'already-filled' },
      { ok: false, reason: 'too-long' },
      { ok: false, reason: 'unknown-id' },
    ])
    // 받은 답은 그대로 붙여 다시 보낸다.
    expect(calls[1].body.messages).toHaveLength(3)
    expect(calls[1].body.messages[1]).toMatchObject({ role: 'assistant', content: [{ type: 'tool_use', id: 't1' }] })
  })

  it('누른 뒤 나타난 선택지를 돌려주고, 다시 읽은 양식을 돌려준다', async () => {
    const { pages } = pagesOn(FORM)
    const { fetch, calls } = fakeFetch(
      (body) => reply([call('t1', 'click', { target: fieldsIn(body).opener('월 선택') }), call('t2', 'look_again', {})]),
      reply([text('끝')]),
    )

    await run(fetch, pages)

    const [clicked, looked] = toolResults(calls[1].body)
    expect(JSON.parse(clicked.content).choices.map((choice: { text: string }) => choice.text)).toEqual(['6월', '7월'])
    expect(JSON.parse(looked.content).fields).toHaveLength(6)
  })

  it('정해 둔 모양이 아닌 호출은 페이지에 시키지 않고 잘못됐다고 돌려준다', async () => {
    const { pages, acts } = pagesOn(FORM)
    const { fetch, calls } = fakeFetch(
      reply([
        call('t1', 'fill_fields', { fills: [{ field: 'ab-1', item: '성명', part: 'value', value: '직접 적은 글' }] }),
        call('t2', 'click', {}),
        call('t3', 'submit_form', {}),
      ]),
      reply([text('끝')]),
    )

    await run(fetch, pages)

    expect(acts).toEqual([])
    expect(toolResults(calls[1].body).map((result) => result.is_error)).toEqual([true, true, true])
    expect(input('name').value).toBe('')
  })

  it('제출 버튼은 눌러 달라고 해도 눌리지 않는다', async () => {
    const { pages } = pagesOn(FORM)
    let submitted = false
    document.querySelector('form')!.addEventListener('submit', () => (submitted = true))
    let clicked = false
    document.getElementById('submit')!.addEventListener('click', () => (clicked = true))
    // 읽은 양식에는 제출 버튼이 없어 id를 알 수 없다. 있을 법한 id를 모두 눌러 본다.
    const { fetch, calls } = fakeFetch(
      (body) => {
        const prefix = fieldsIn(body).id('지원자명').replace(/\d+$/, '')
        return reply(Array.from({ length: 20 }, (_, index) => call(`t${index}`, 'click', { target: `${prefix}${index + 1}` })))
      },
      reply([text('끝')]),
    )

    await run(fetch, pages)

    expect(calls[0].raw).not.toContain('지원서 제출')
    expect(clicked).toBe(false)
    expect(submitted).toBe(false)
  })
})

describe('runFormAgent: 진행 상황과 끝', () => {
  it('한 일을 차례로 알린다', async () => {
    const { pages } = pagesOn(FORM)
    const events: AgentEvent[] = []
    const { fetch } = fakeFetch(
      (body) => {
        const { id, opener } = fieldsIn(body)
        return reply([
          call('t1', 'fill_fields', {
            fills: [
              { field: id('지원자명'), item: '성명', part: 'whole' },
              { field: id('E-mail'), item: '이메일', part: 'whole' },
            ],
          }),
          call('t2', 'click', { target: opener('월 선택') }),
          call('t3', 'look_again', {}),
        ])
      },
      reply([text('끝')]),
    )

    await run(fetch, pages, { onProgress: (event: AgentEvent) => events.push(event) })

    expect(events).toEqual([
      { kind: 'thinking', turn: 1 },
      { kind: 'filled', item: '성명', field: '지원자명' },
      { kind: 'skipped', item: '이메일', field: 'E-mail', reason: 'already-filled' },
      { kind: 'clicked', target: '월 선택', ok: true },
      { kind: 'looking' },
      { kind: 'thinking', turn: 2 },
    ])
  })

  it('채울 칸이 없는 페이지에서는 Claude를 부르지 않는다', async () => {
    const { pages } = pagesOn('<p>공고 내용</p><a href="/apply">지원하기</a>')
    const { fetch, calls } = fakeFetch()

    await expect(run(fetch, pages)).rejects.toThrow('채울 칸을 찾지 못했습니다')
    expect(calls).toEqual([])
  })

  it('정해 둔 횟수만큼 묻고도 끝나지 않으면 그때까지 넣은 것으로 끝낸다', async () => {
    const { pages } = pagesOn(FORM)
    const again = () => reply([call('t', 'look_again', {})])
    const { fetch, calls } = fakeFetch(
      (body) => reply([call('t', 'fill_fields', { fills: [{ field: fieldsIn(body).id('지원자명'), item: '성명', part: 'whole' }] })]),
      ...Array.from({ length: MAX_TURNS - 1 }, () => again),
    )

    const outcome = await run(fetch, pages)

    expect(calls).toHaveLength(MAX_TURNS)
    expect(outcome).toEqual({ filled: ['성명'], summary: '', finished: false })
  })

  it('정해 둔 개수를 넘는 일은 페이지에 시키지 않는다', async () => {
    const { pages, acts } = pagesOn(FORM)
    const { fetch, calls } = fakeFetch(
      (body) => {
        const field = fieldsIn(body).id('E-mail')
        const fills = Array.from({ length: 100 }, () => ({ field, item: '이메일', part: 'whole' }))
        return reply([call('t1', 'fill_fields', { fills }), call('t2', 'fill_fields', { fills })])
      },
      reply([text('끝')]),
    )

    await run(fetch, pages)

    expect(acts.flat()).toHaveLength(MAX_STEPS)
    const second = JSON.parse(toolResults(calls[1].body)[1].content)
    expect(second.at(-1)).toMatchObject({ ok: false, reason: 'step-limit-reached' })
  })

  it('Claude가 답하지 않거나 끝까지 답하지 못하면 이유를 알린다', async () => {
    const { pages } = pagesOn(FORM)
    await expect(run(fakeFetch(reply([], 'refusal')).fetch, pages)).rejects.toThrow('답하지 않았습니다')
    await expect(
      run(fakeFetch(reply([call('t1', 'click', { target: 'x' })], 'max_tokens')).fetch, pages),
    ).rejects.toThrow('끝까지 보지 못했습니다')
    // 끝까지 받지 못한 답의 도구 호출은 하지 않는다.
    expect(input('name').value).toBe('')
  })

  it('API가 거절하면 까닭을 알려 준다', async () => {
    const { pages } = pagesOn(FORM)
    const failure = (response: Response) => run(fakeFetch(response).fetch, pages).catch((error: unknown) => error)

    const badKey = await failure(apiError(401, 'authentication_error', 'invalid x-api-key'))
    expect(badKey).toBeInstanceOf(AgentError)
    expect((badKey as Error).message).toBe('API 키가 맞지 않습니다. 키를 지우고 다시 넣어 주세요.')
    expect(((await failure(apiError(403, 'permission_error', 'no'))) as Error).message).toContain(
      '이 API 키로는 AI 자동입력을 할 수 없습니다',
    )
    expect(((await failure(apiError(400, 'invalid_request_error', 'tools.0: bad'))) as Error).message).toBe(
      'Claude API가 요청을 받아들이지 않았습니다 (오류 코드 400). API가 알려 준 이유: tools.0: bad',
    )
  })

  it('중단하면 멈추고, 그때까지 넣은 칸은 그대로 둔다', async () => {
    const { pages } = pagesOn(FORM)
    const controller = new AbortController()
    const { fetch, calls } = fakeFetch((body) =>
      reply([call('t1', 'fill_fields', { fills: [{ field: fieldsIn(body).id('지원자명'), item: '성명', part: 'whole' }] })]),
    )

    const outcome = run(fetch, pages, {
      signal: controller.signal,
      onProgress: (event: AgentEvent) => {
        if (event.kind === 'filled') controller.abort()
      },
    })

    await expect(outcome).rejects.toThrow('AI 자동입력을 중단했습니다.')
    expect(calls).toHaveLength(1)
    expect(input('name').value).toBe('김가상')
  })

  it('확장 프로그램이 답하지 않으면 그 이유를 그대로 알린다', async () => {
    const { pages } = pagesOn(FORM)
    const broken: AgentPages = {
      look: pages.look,
      act: async () => {
        throw new AgentError('확장 프로그램이 답하지 않았습니다.')
      },
    }
    const { fetch } = fakeFetch((body) => reply([call('t1', 'click', { target: fieldsIn(body).opener('월 선택') })]))

    await expect(run(fetch, broken)).rejects.toThrow('확장 프로그램이 답하지 않았습니다.')
  })
})

describe('runFormAgent: 답을 흘려받기 (확장 프로그램의 배경 스크립트에서)', () => {
  const streamed = (content: Block[], stopReason?: string) => streamedReply(AGENT_MODEL, content, stopReason)
  /** 온전한 JSON이 아닌 값을 넣은 도구 호출 */
  const broken = (id: string, name: string, raw: string): Block => ({ type: 'tool_use', id, name, input: {}, raw })

  it('흘려받은 조각을 모아 칸을 채운다. 도구에 넣을 값도 만들어지는 대로 보내 달라고 한다', async () => {
    const { pages } = pagesOn(FORM)
    const { fetch, calls } = fakeFetch(
      (body) => {
        const { id } = fieldsIn(body)
        return streamed([
          text('이름과 전화번호를 넣겠습니다.'),
          call('t1', 'fill_fields', {
            fills: [
              { field: id('지원자명'), item: '성명', part: 'whole' },
              { field: id('휴대폰', 0), item: '연락처', part: 'phone_1' },
            ],
          }),
        ])
      },
      streamed([text('성명과 연락처를 넣었습니다.')]),
    )

    const outcome = await run(fetch, pages, { stream: true })

    expect([input('name').value, input('p1').value]).toEqual(['김가상', '010'])
    expect(outcome).toEqual({ filled: ['성명', '연락처'], summary: '성명과 연락처를 넣었습니다.', finished: true })
    expect(calls).toHaveLength(2)
    for (const { body, raw } of calls) {
      expect(body.stream).toBe(true)
      expect(body.tools.every((tool: { eager_input_streaming?: boolean }) => tool.eager_input_streaming === true)).toBe(true)
      for (const secret of Object.values(values)) expect(raw).not.toContain(secret)
    }
    // 받은 답을 그대로 다시 보낸다.
    expect(calls[1].body.messages[1].content.map((block: Block) => block.type)).toEqual(['text', 'tool_use'])
    expect(toolResults(calls[1].body)[0].tool_use_id).toBe('t1')
  })

  it('흘려받지 않을 때(앱 화면에서)는 그 표시를 보내지 않는다', async () => {
    const { pages } = pagesOn(FORM)
    const { fetch, calls } = fakeFetch(reply([text('끝')]))
    await run(fetch, pages)
    expect(calls[0].body.tools.some((tool: object) => 'eager_input_streaming' in tool)).toBe(false)
  })

  it('도구에 넣을 값이 깨져서 오면 페이지에 시키지 않고 같은 것을 한 번 더 묻는다', async () => {
    const { pages, acts } = pagesOn(FORM)
    const { fetch, calls } = fakeFetch(
      streamed([broken('t1', 'fill_fields', '{"fills": ]]')]),
      (body) => streamed([call('t2', 'fill_fields', { fills: [{ field: fieldsIn(body).id('지원자명'), item: '성명', part: 'whole' }] })]),
      streamed([text('성명을 넣었습니다.')]),
    )

    const outcome = await run(fetch, pages, { stream: true })

    expect(outcome.filled).toEqual(['성명'])
    expect(calls).toHaveLength(3)
    // 깨진 답은 버리고 처음과 같은 것을 물었다.
    expect(calls[1].body.messages).toEqual(calls[0].body.messages)
    expect(acts).toHaveLength(1)
  })

  it('두 번 다 깨져서 오면 그만둔다', async () => {
    const { pages, acts } = pagesOn(FORM)
    const { fetch, calls } = fakeFetch(
      streamed([broken('t1', 'fill_fields', '{"fills": ]]')]),
      streamed([broken('t1', 'fill_fields', '{"fills": ]]')]),
    )
    await expect(run(fetch, pages, { stream: true })).rejects.toBeInstanceOf(AgentError)
    expect(calls).toHaveLength(2)
    expect(acts).toEqual([])
  })

  it('값이 중간에 끊겨 정해 둔 모양이 아니게 되면 페이지에 시키지 않고 Claude에게 잘못됐다고 돌려준다', async () => {
    const { pages, acts } = pagesOn(FORM)
    const { fetch, calls } = fakeFetch(streamed([broken('t1', 'fill_fields', '{"fills": [')]), streamed([text('끝')]))

    await run(fetch, pages, { stream: true })

    expect(acts).toEqual([])
    const [result] = toolResults(calls[1].body)
    expect(result.is_error).toBe(true)
    expect(result.content).toContain('INVALID_INPUT')
  })

  it('끝까지 받지 못한 답의 도구 호출은 하지 않는다', async () => {
    const { pages, acts } = pagesOn(FORM)
    const { fetch } = fakeFetch((body) =>
      streamed([call('t1', 'fill_fields', { fills: [{ field: fieldsIn(body).id('지원자명'), item: '성명', part: 'whole' }] })], 'max_tokens'),
    )
    await expect(run(fetch, pages, { stream: true })).rejects.toThrow('끝까지 보지 못했습니다')
    expect(acts).toEqual([])
    expect(input('name').value).toBe('')
  })

  it('API가 거절하면 다시 묻지 않고 까닭을 알려 준다', async () => {
    const { pages } = pagesOn(FORM)
    const { fetch, calls } = fakeFetch(apiError(401, 'authentication_error', 'invalid x-api-key'))
    await expect(run(fetch, pages, { stream: true })).rejects.toThrow('API 키가 맞지 않습니다')
    expect(calls).toHaveLength(1)
  })
})

describe('runFormAgent: Claude 앱처럼 채우기', () => {
  /** Claude에게 보여 줄 자료. 모두 가상의 값이다. */
  const materials = {
    profile: profile.map((item) => ({ name: item.label, value: item.value })),
    references: [{ name: '전에 쓴 지원서.docx', text: '성명 | 김가상 (KIM GASANG)\n최종학교 | 가상대학교 경영학과' }],
  }
  const SMART_FORM = `
    <form>
      <table>
        <tr><th>영문 이름</th><td><input id="english"></td></tr>
        <tr><th>휴대폰 (- 없이)</th><td><input id="phone" maxlength="11"></td></tr>
        <tr><th>최종 학교</th><td><input id="school" value="먼저 적어 둔 학교"></td></tr>
        <tr><th>출생 연도</th><td><select id="year"><option>선택</option><option>2000년</option><option>2001년</option></select></td></tr>
        <tr><th>생년월일</th><td><input type="date" id="birth"></td></tr>
        <tr><th>출생 월</th><td>
          <button type="button" id="open">월 선택</button>
          <input type="hidden" id="month">
          <ul id="months" hidden><li><a href="#">6월</a></li><li><a href="#">7월</a></li></ul>
        </td></tr>
      </table>
    </form>
  `
  /** 처음 보낸 글의 <채울 양식>에서 이름으로 칸의 id를 찾는다. */
  const smartFields = (body: Record<string, any>) => {
    const prompt: string = body.messages[0].content
    const snapshot = JSON.parse(prompt.split('<채울 양식>\n')[1].split('\n</채울 양식>')[0])
    return {
      id: (label: string): string => snapshot.fields.find((field: { label: string }) => field.label === label).id,
      opener: (label: string): string => snapshot.openers.find((opener: { text: string }) => opener.text === label).id,
    }
  }
  /** 손에 건넨 이번 일에만 쓰는 글까지 적어 두는 가짜 페이지 */
  const smartPages = () => {
    const { pages } = pagesOn(SMART_FORM)
    const extras: Array<Record<string, string> | undefined> = []
    const act: AgentPages['act'] = async (steps, extra) => {
      extras.push(extra)
      return readResults([await agentOnPage({ kind: 'act', steps, values: { ...values, ...extra }, settleMs: 0 })], steps.length)
    }
    return { pages: { look: pages.look, act }, extras }
  }

  it('내 정보의 내용과 참고 파일의 글을 보내고, 글을 쓰는 도구를 쓰게 한다', async () => {
    const { pages } = smartPages()
    const { fetch, calls } = fakeFetch(reply([text('넣을 칸이 없습니다.')]))

    await run(fetch, pages, { materials })

    const { body, raw } = calls[0]
    expect(body.system).toContain('사용자가 준 자료로 채웁니다')
    expect(body.thinking).toEqual({ type: 'adaptive' })
    expect(body.output_config).toBeUndefined()
    expect(body.tools.map((tool: { name: string }) => tool.name)).toEqual(['write_fields', 'click', 'pick_option', 'look_again'])
    for (const value of ['김가상', '010-1234-5678', 'gasang@example.com', 'KIM GASANG', '가상대학교', '전에 쓴 지원서.docx']) {
      expect(raw).toContain(value)
    }
    expect(body.messages[0].content).toContain('<내 정보>')
    expect(body.messages[0].content).toContain('영문 이름')
  })

  it('Claude가 쓴 글이 칸에 그대로 들어가고, 고르는 칸과 날짜 칸도 채우며, 이미 적힌 칸은 두고 한 일을 알린다', async () => {
    const { pages } = smartPages()
    const events: AgentEvent[] = []
    const { fetch, calls } = fakeFetch(
      (body) => {
        const { id } = smartFields(body)
        return reply([
          call('t1', 'write_fields', {
            fills: [
              { field: id('영문 이름'), text: 'KIM GASANG' },
              { field: id('휴대폰 (- 없이)'), text: '01012345678' },
              { field: id('최종 학교'), text: '가상대학교' },
              { field: id('출생 연도'), text: '2001년' },
              { field: id('생년월일'), text: '2001-07-09' },
            ],
          }),
        ])
      },
      (body) => reply([call('t2', 'click', { target: smartFields(body).opener('월 선택') })]),
      (body) => reply([call('t3', 'pick_option', { opener: smartFields(body).opener('월 선택'), text: '7월' })]),
      reply([text('채웠습니다.')]),
    )

    const outcome = await run(fetch, pages, { materials, onProgress: (event: AgentEvent) => events.push(event) })

    expect(input('english').value).toBe('KIM GASANG')
    expect(input('phone').value).toBe('01012345678')
    expect(input('school').value).toBe('먼저 적어 둔 학교')
    expect((document.getElementById('year') as HTMLSelectElement).value).toBe('2001년')
    expect(input('birth').value).toBe('2001-07-09')
    expect(input('month').value).toBe('7월')
    // 넣은 칸의 이름으로 알린다.
    expect(outcome.filled).toEqual(['영문 이름', '휴대폰 (- 없이)', '출생 연도', '생년월일', '월 선택'])
    expect(events.filter((event) => event.kind === 'wrote').map((event) => event.field)).toEqual(outcome.filled)
    expect(events).toContainEqual({ kind: 'skipped', item: 'Claude가 쓴 글', field: '최종 학교', reason: 'already-filled' })
    // Claude에게 돌려준 결과에는 됐는지와 안 된 이유만 있다.
    expect(JSON.parse(toolResults(calls[1].body)[0].content).map((one: { ok: boolean }) => one.ok)).toEqual([true, true, false, true, true])
  })

  it('글자 수 제한을 넘는 글과 선택지에 없는 글은 넣지 않고 까닭을 돌려준다', async () => {
    const { pages } = smartPages()
    const { fetch, calls } = fakeFetch(
      (body) => {
        const { id } = smartFields(body)
        return reply([
          call('t1', 'write_fields', {
            fills: [
              { field: id('휴대폰 (- 없이)'), text: '010-1234-5678' },
              { field: id('출생 연도'), text: '1999년' },
            ],
          }),
        ])
      },
      reply([text('넣지 못했습니다.')]),
    )

    const outcome = await run(fetch, pages, { materials })

    expect(input('phone').value).toBe('')
    expect(outcome.filled).toEqual([])
    expect(JSON.parse(toolResults(calls[1].body)[0].content)).toEqual([
      { field: expect.any(String), ok: false, reason: 'too-long' },
      { field: expect.any(String), ok: false, reason: 'no-matching-option' },
    ])
  })

  it('자료를 주지 않으면 글을 쓰는 도구는 없고, 불러도 하지 않는다', async () => {
    const { pages, extras } = smartPages()
    const { fetch, calls } = fakeFetch(
      (body) => reply([call('t1', 'write_fields', { fills: [{ field: fieldsIn(body).id('영문 이름'), text: 'KIM GASANG' }] })]),
      reply([text('끝.')]),
    )

    await run(fetch, pages)

    expect(input('english').value).toBe('')
    expect(extras).toEqual([])
    expect(toolResults(calls[1].body)[0].is_error).toBe(true)
    expect(calls[0].raw).not.toContain('김가상')
  })
})
