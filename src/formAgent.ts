import type Anthropic from '@anthropic-ai/sdk'
import { z } from 'zod'
import { explainClaudeError, type ErrorWords } from './claudeErrors.ts'
import type { AgentProgress } from './domain/agentNotice.ts'
import { AgentError, type AgentPages } from './domain/agentPages.ts'
import {
  AGENT_SYSTEM_PROMPT,
  SMART_AGENT_PROMPT,
  buildAgentPrompt,
  buildSmartAgentPrompt,
  describePages,
  type AgentItem,
  type AgentMaterials,
} from './domain/agentPrompt.ts'
import { VALUE_PARTS, type PageSnapshot, type PageStep, type StepResult } from './domain/pageAgent.ts'

/** AI 자동입력에 쓰는 Claude 모델 */
export const AGENT_MODEL = 'claude-opus-5-5'

/** Claude에게 묻는 최대 횟수. 넘으면 그때까지 넣은 것으로 끝낸다. */
export const MAX_TURNS = 12
/** 한 번의 자동입력에서 페이지에 하는 일(칸 채우기, 누르기)의 최대 개수 */
export const MAX_STEPS = 150
/** 답을 흘려받다가 도구에 넣을 값이 깨져서 왔을 때, 같은 것을 묻는 횟수의 한도 */
const STREAM_TRIES = 2

/** 진행 상황. 화면에 한 줄씩 보여 준다. */
export type AgentEvent = AgentProgress

export interface AgentRequest {
  apiKey: string
  /** 내 정보 항목의 이름과 내용의 종류. 내용은 받지 않는다. */
  items: AgentItem[]
  /** 채용 사이트 페이지를 보고 만지는 손. 항목의 내용은 이 안에서만 쓰인다. */
  pages: AgentPages
  /**
   * 있으면 "Claude 앱처럼 채우기"다. 내 정보의 내용과 참고 파일의 글을 Claude에게 보여 주고,
   * Claude가 칸마다 들어갈 글을 직접 쓴다. 이때는 내 정보의 내용과 참고 파일의 글이 Claude API로 간다.
   * 사용자가 켰을 때만 넣는다. 없으면 항목 이름만 보내는 방식이다.
   */
  materials?: AgentMaterials
  /** 사용자가 중단을 누르면 멈춘다. */
  signal?: AbortSignal
  onProgress?: (event: AgentEvent) => void
  /**
   * 참이면 Claude의 답을 만들어지는 대로 흘려받는다(스트리밍). 확장 프로그램의 배경 스크립트에서 부를 때 쓴다.
   * 브라우저는 배경 스크립트가 보낸 요청의 답이 30초 안에 오기 시작하지 않으면 그 스크립트를 멈추기 때문이다.
   */
  stream?: boolean
  /** 테스트에서 네트워크 대신 쓸 fetch */
  fetch?: typeof globalThis.fetch
}

export interface AgentOutcome {
  /** 칸에 넣은 항목의 이름 */
  filled: string[]
  /** Claude가 마지막에 남긴 정리 */
  summary: string
  /** 정해 둔 횟수 안에 끝냈는지. false면 다 하지 못하고 멈춘 것이다. */
  finished: boolean
}

const ERROR_WORDS: ErrorWords = {
  stopped: 'AI 자동입력을 중단했습니다.',
  failed: 'AI 자동입력을 하다가 문제가 생겼습니다. 다시 시도해 주세요.',
  forbidden: '이 API 키로는 AI 자동입력을 할 수 없습니다. Claude 콘솔에서 키의 권한을 확인해 주세요.',
}

const PART_GUIDE =
  '항목의 내용에서 넣을 부분과 모양. whole: 내용 그대로. year, month, day: 날짜의 연, 월, 일. ' +
  'date_iso: 1999-03-05, date_dots: 1999.03.05, date_compact: 19990305, date_short: 990305. ' +
  'phone_1, phone_2, phone_3: 전화번호의 첫째, 둘째, 셋째 마디. phone_digits: 숫자만, phone_dashed: -로 나눔. ' +
  'email_id: 이메일의 @ 앞, email_domain: @ 뒤.'

const part = { type: 'string', enum: [...VALUE_PARTS], description: PART_GUIDE }

/** Claude가 쓰는 도구. 어느 도구도 칸에 넣을 글을 받지 않는다. 항목의 이름만 받는다. */
const PLAIN_TOOLS: Anthropic.Tool[] = [
  {
    name: 'fill_fields',
    description:
      '양식의 칸에 내 정보 항목의 내용을 넣는다. 여러 칸을 한 번에 넣을 수 있다. ' +
      'text, textarea, date, month 칸에는 내용을 적고, select와 radio 칸은 내용과 맞는 선택지를 고른다. ' +
      '이미 내용이 있는 칸은 넣지 않고 already-filled로 실패한다. 결과에는 칸마다 됐는지와 안 된 이유만 있다.',
    input_schema: {
      type: 'object',
      properties: {
        fills: {
          type: 'array',
          description: '넣을 칸들',
          items: {
            type: 'object',
            properties: {
              field: { type: 'string', description: '칸의 id' },
              item: { type: 'string', description: '내 정보의 항목 이름' },
              part,
            },
            required: ['field', 'item', 'part'],
          },
        },
      },
      required: ['fills'],
    },
  },
  {
    name: 'click',
    description:
      '선택지를 펼치는 버튼(openers의 id), 직접 적을 수 없는 칸(readOnly인 칸의 id), 또는 앞서 펼쳐진 선택지(choices의 id)를 누른다. ' +
      '누른 뒤 새로 나타난 선택지를 choices로 돌려준다. 제출 버튼, 다른 주소로 가는 링크, 제출·저장·동의 같은 말이 적힌 것은 눌리지 않는다.',
    input_schema: {
      type: 'object',
      properties: { target: { type: 'string', description: '누를 것의 id' } },
      required: ['target'],
    },
  },
  {
    name: 'pick_option',
    description:
      'click으로 펼친 선택지 가운데 내 정보 항목의 내용과 맞는 것을 누른다. 어느 선택지가 맞는지는 도구가 사용자의 브라우저에서 견주어 고른다.',
    input_schema: {
      type: 'object',
      properties: {
        opener: { type: 'string', description: '선택지를 펼칠 때 click에 넣었던 id' },
        item: { type: 'string', description: '내 정보의 항목 이름' },
        part,
      },
      required: ['opener', 'item', 'part'],
    },
  },
  {
    name: 'look_again',
    description: '양식을 다시 읽는다. 누른 뒤 칸이 새로 생겼거나, 칸의 id를 찾을 수 없다는 결과(unknown-id)가 나왔을 때 쓴다.',
    input_schema: { type: 'object', properties: {} },
  },
]

/** "Claude 앱처럼 채우기"에서 쓰는 도구. Claude가 칸에 넣을 글을 직접 쓴다. */
const SMART_TOOLS: Anthropic.Tool[] = [
  {
    name: 'write_fields',
    description:
      '양식의 칸에 글을 넣는다. 여러 칸을 한 번에 넣을 수 있다. text는 그 칸에 그대로 들어갈 글이다. ' +
      'select와 radio 칸은 options에 있는 선택지의 글을 그대로 적으면 그 선택지가 골라진다. ' +
      'date 칸은 1999-03-05, month 칸은 1999-03 모양으로 적는다. ' +
      '이미 내용이 있는 칸은 넣지 않고 already-filled로 실패한다. 결과에는 칸마다 됐는지와 안 된 이유만 있다.',
    input_schema: {
      type: 'object',
      properties: {
        fills: {
          type: 'array',
          description: '넣을 칸들',
          items: {
            type: 'object',
            properties: {
              field: { type: 'string', description: '칸의 id' },
              text: { type: 'string', description: '칸에 넣을 글' },
            },
            required: ['field', 'text'],
          },
        },
      },
      required: ['fills'],
    },
  },
  PLAIN_TOOLS[1],
  {
    name: 'pick_option',
    description: 'click으로 펼친 선택지 가운데 text와 맞는 것을 누른다. text에는 펼쳐진 선택지(choices)의 글을 그대로 적는다.',
    input_schema: {
      type: 'object',
      properties: {
        opener: { type: 'string', description: '선택지를 펼칠 때 click에 넣었던 id' },
        text: { type: 'string', description: '고를 선택지의 글' },
      },
      required: ['opener', 'text'],
    },
  },
  PLAIN_TOOLS[3],
]

const id = z.string().min(1).max(40)
const itemName = z.string().min(1).max(200)
const valuePart = z.enum(VALUE_PARTS)
const fillInput = z.object({ fills: z.array(z.object({ field: id, item: itemName, part: valuePart })).min(1).max(100) })
const clickInput = z.object({ target: id })
const pickInput = z.object({ opener: id, item: itemName, part: valuePart })
const written = z.string().min(1).max(8000)
const writeInput = z.object({ fills: z.array(z.object({ field: id, text: written })).min(1).max(100) })
const pickTextInput = z.object({ opener: id, text: written })

/**
 * 채용 사이트 페이지의 양식을 Claude가 보고, 내 정보 항목을 알맞은 칸에 넣게 한다.
 *
 * Claude에게 가는 것은 양식의 생김새(칸 이름, 선택지)와 내 정보의 항목 이름·내용의 종류뿐이다.
 * 항목의 내용은 이 함수에 들어오지 않는다. 내용을 칸에 넣는 일은 request.pages가 사용자의 브라우저 안에서 한다.
 * 제출은 하지 않는다.
 */
export async function runFormAgent(request: AgentRequest): Promise<AgentOutcome> {
  // SDK는 AI 자동입력을 누를 때만 내려받는다.
  const sdk = await import('@anthropic-ai/sdk')
  try {
    return await converse(request, sdk.default)
  } catch (error) {
    throw error instanceof AgentError ? error : new AgentError(explainClaudeError(error, sdk, ERROR_WORDS))
  }
}

async function converse(request: AgentRequest, Client: typeof Anthropic): Promise<AgentOutcome> {
  const hands = new Hands(request)
  const pages = await hands.look()
  if (!pages.some((page) => page.fields.length > 0)) {
    throw new AgentError(
      '채용 사이트 페이지에서 채울 칸을 찾지 못했습니다. 지원서나 이력서를 쓰는 화면을 연 뒤 다시 누르세요.',
    )
  }

  const client = new Client({
    apiKey: request.apiKey,
    // 서버 없이 브라우저에서 사용자가 넣은 자기 키로 직접 부른다.
    dangerouslyAllowBrowser: true,
    fetch: request.fetch,
  })
  const messages: Anthropic.MessageParam[] = [
    {
      role: 'user',
      content: request.materials ? buildSmartAgentPrompt(request.materials, pages) : buildAgentPrompt(request.items, pages),
    },
  ]

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    request.onProgress?.({ kind: 'thinking', turn })
    const message = await ask(client, Client, request, messages)

    if (message.stop_reason === 'refusal') {
      throw new AgentError('Claude가 이 양식에는 답하지 않았습니다. 이름이 같은 칸만 채우는 방식으로 채워 보세요.')
    }
    if (message.stop_reason === 'max_tokens' || message.stop_reason === 'model_context_window_exceeded') {
      throw new AgentError('양식이 너무 커서 Claude가 끝까지 보지 못했습니다. 이름이 같은 칸만 채우는 방식으로 채워 보세요.')
    }

    const calls = message.content.filter((block): block is Anthropic.ToolUseBlock => block.type === 'tool_use')
    if (message.stop_reason !== 'tool_use' || calls.length === 0) {
      const summary = message.content
        .filter((block) => block.type === 'text')
        .map((block) => block.text)
        .join('')
        .trim()
      return { filled: hands.filled(), summary, finished: true }
    }

    // 받은 답을 그대로 붙여야 Claude가 자기 생각과 도구 호출을 이어 갈 수 있다.
    messages.push({ role: 'assistant', content: message.content })
    const results: Anthropic.ToolResultBlockParam[] = []
    for (const call of calls) {
      results.push({ type: 'tool_result', tool_use_id: call.id, ...(await hands.use(call.name, call.input)) })
    }
    messages.push({ role: 'user', content: results })
  }
  return { filled: hands.filled(), summary: '', finished: false }
}

/** Claude에게 한 번 묻고 답을 받는다. */
async function ask(
  client: Anthropic,
  Client: typeof Anthropic,
  request: AgentRequest,
  messages: Anthropic.MessageParam[],
): Promise<Anthropic.Message> {
  const smart = request.materials !== undefined
  const body = {
    model: AGENT_MODEL,
    max_tokens: 16000,
    system: smart ? SMART_AGENT_PROMPT : AGENT_SYSTEM_PROMPT,
    // 글을 직접 쓰는 방식에서는 자료를 읽고 칸마다 무엇을 적을지 따져 보게 한다.
    ...(smart ? { thinking: { type: 'adaptive' as const } } : { output_config: { effort: 'medium' as const } }),
    messages,
  }
  const options = { signal: request.signal }
  const offered = smart ? SMART_TOOLS : PLAIN_TOOLS
  if (!request.stream) return client.messages.create({ ...body, tools: offered }, options)

  // 흘려받을 때는 도구에 넣을 값도 만들어지는 대로 오게 한다. 그 값이 온전한 JSON이 아니면 SDK가 오류를 내는데,
  // 그때만 같은 것을 한 번 더 묻는다. API가 알려 준 오류(키가 맞지 않음, 요청이 많음, 중단)는 다시 묻지 않는다.
  // 온전한 JSON이지만 정해 둔 모양이 아닌 값은 Hands.use가 걸러 Claude에게 돌려준다.
  const tools = offered.map((tool) => ({ ...tool, eager_input_streaming: true }))
  for (let attempt = 1; ; attempt++) {
    try {
      return await client.messages.stream({ ...body, tools }, options).finalMessage()
    } catch (error) {
      if (error instanceof Client.APIError || attempt >= STREAM_TRIES) throw error
    }
  }
}

/** 도구 호출을 페이지에서 하는 일로 바꿔 시키고, Claude에게 돌려줄 결과를 만든다. */
class Hands {
  private readonly request: AgentRequest
  /** 칸과 버튼의 id별 이름. 진행 상황을 보여 줄 때 쓴다. */
  private readonly names = new Map<string, string>()
  private readonly done = new Set<string>()
  private steps = 0
  /** Claude가 쓴 글에 붙이는 번호. 글은 이 이름으로 페이지에 건넨다. */
  private texts = 0

  constructor(request: AgentRequest) {
    this.request = request
  }

  filled(): string[] {
    return [...this.done]
  }

  async look(): Promise<PageSnapshot[]> {
    this.stopIfAborted()
    const pages = await this.request.pages.look()
    for (const page of pages) {
      for (const field of page.fields) this.names.set(field.id, field.label || field.group || field.placeholder || '')
      for (const opener of page.openers) this.names.set(opener.id, opener.text)
    }
    return pages
  }

  async use(name: string, input: unknown): Promise<{ content: string; is_error?: boolean }> {
    if (name === 'look_again') {
      this.request.onProgress?.({ kind: 'looking' })
      return { content: describePages(await this.look()) }
    }

    if (name === 'fill_fields') {
      const parsed = fillInput.safeParse(input)
      if (!parsed.success) return invalid(input)
      const { fills } = parsed.data
      const results = await this.act(
        fills.map((fill) => ({ do: 'fill', id: fill.field, item: fill.item, part: fill.part })),
      )
      fills.forEach((fill, index) => {
        const result = results[index]
        const field = this.names.get(fill.field) ?? ''
        if (result.ok) {
          this.done.add(fill.item)
          this.request.onProgress?.({ kind: 'filled', item: fill.item, field })
        } else {
          this.request.onProgress?.({ kind: 'skipped', item: fill.item, field, reason: result.reason })
        }
      })
      return {
        content: JSON.stringify(fills.map((fill, index) => ({ field: fill.field, ...outcomeOf(results[index]) }))),
      }
    }

    if (name === 'write_fields' && this.request.materials) {
      const parsed = writeInput.safeParse(input)
      if (!parsed.success) return invalid(input)
      const { fills } = parsed.data
      // 페이지의 손은 항목 이름으로 내용을 찾아 넣는다. Claude가 쓴 글을 이번 일에만 쓰는 이름으로 건넨다.
      const extra: Record<string, string> = {}
      const steps: PageStep[] = fills.map((fill) => {
        const item = this.textName()
        extra[item] = fill.text
        return { do: 'fill', id: fill.field, item, part: 'whole' }
      })
      const results = await this.act(steps, extra)
      fills.forEach((fill, index) => {
        const result = results[index]
        const field = this.names.get(fill.field) ?? ''
        if (result.ok) {
          this.done.add(field === '' ? WRITTEN : field)
          this.request.onProgress?.({ kind: 'wrote', field })
        } else {
          this.request.onProgress?.({ kind: 'skipped', item: WRITTEN, field, reason: result.reason })
        }
      })
      return {
        content: JSON.stringify(fills.map((fill, index) => ({ field: fill.field, ...outcomeOf(results[index]) }))),
      }
    }

    if (name === 'pick_option' && this.request.materials) {
      const parsed = pickTextInput.safeParse(input)
      if (!parsed.success) return invalid(input)
      const { opener, text } = parsed.data
      const item = this.textName()
      const [result] = await this.act([{ do: 'pick', id: opener, item, part: 'whole' }], { [item]: text })
      const field = this.names.get(opener) ?? ''
      if (result.ok) {
        this.done.add(field === '' ? WRITTEN : field)
        this.request.onProgress?.({ kind: 'wrote', field })
      } else {
        this.request.onProgress?.({ kind: 'skipped', item: WRITTEN, field, reason: result.reason })
      }
      return { content: JSON.stringify(outcomeOf(result)) }
    }

    if (name === 'click') {
      const parsed = clickInput.safeParse(input)
      if (!parsed.success) return invalid(input)
      const [result] = await this.act([{ do: 'click', id: parsed.data.target }])
      if (result.ok) for (const choice of result.choices ?? []) this.names.set(choice.id, choice.text)
      this.request.onProgress?.({ kind: 'clicked', target: this.names.get(parsed.data.target) ?? '', ok: result.ok })
      return { content: JSON.stringify(result) }
    }

    if (name === 'pick_option') {
      const parsed = pickInput.safeParse(input)
      if (!parsed.success) return invalid(input)
      const { opener, item, part } = parsed.data
      const [result] = await this.act([{ do: 'pick', id: opener, item, part }])
      const field = this.names.get(opener) ?? ''
      if (result.ok) {
        this.done.add(item)
        this.request.onProgress?.({ kind: 'filled', item, field })
      } else {
        this.request.onProgress?.({ kind: 'skipped', item, field, reason: result.reason })
      }
      return { content: JSON.stringify(outcomeOf(result)) }
    }

    return { content: `unknown tool: ${name}`, is_error: true }
  }

  private textName(): string {
    this.texts += 1
    // 내 정보의 항목 이름은 앞뒤 빈칸을 떼어 두므로, 빈칸으로 시작하는 이름은 겹치지 않는다.
    return ` ai ${this.texts}`
  }

  private async act(steps: PageStep[], extra?: Record<string, string>): Promise<StepResult[]> {
    this.stopIfAborted()
    // 정해 둔 개수를 넘는 일은 페이지에 시키지 않는다.
    const allowed = steps.slice(0, Math.max(0, MAX_STEPS - this.steps))
    this.steps += allowed.length
    const results = allowed.length > 0 ? await this.request.pages.act(allowed, extra) : []
    return steps.map((_, index) => results[index] ?? { ok: false, reason: 'step-limit-reached' })
  }

  private stopIfAborted() {
    if (this.request.signal?.aborted) throw new AgentError(ERROR_WORDS.stopped)
  }
}

/** Claude가 쓴 글을 넣은 칸에 이름이 없을 때, 그리고 넣지 못했을 때 항목 이름 자리에 쓰는 말 */
const WRITTEN = 'Claude가 쓴 글'

/** Claude에게 돌려줄 결과. 됐는지와 안 된 이유만 남긴다. */
function outcomeOf(result: StepResult): { ok: true } | { ok: false; reason: string } {
  return result.ok ? { ok: true } : { ok: false, reason: result.reason }
}

/** 도구에 넣은 값이 정해 둔 모양이 아닐 때 Claude에게 돌려주는 결과 */
function invalid(input: unknown): { content: string; is_error: true } {
  return { content: JSON.stringify({ INVALID_INPUT: JSON.stringify(input ?? null).slice(0, 500) }), is_error: true }
}
