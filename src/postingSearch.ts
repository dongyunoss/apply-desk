import type Anthropic from '@anthropic-ai/sdk'
import { parsePostingsText, type ImportResult } from './domain/importPostings.ts'
import { buildSearchPrompt, SEARCH_LIMITS, SEARCH_SYSTEM_PROMPT } from './domain/searchPrompt.ts'
import { keepFromSources, SOURCE_DOMAINS } from './domain/sources.ts'

type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam
type BetaContentBlock = Anthropic.Beta.Messages.BetaContentBlock
type BetaContentBlockParam = Anthropic.Beta.Messages.BetaContentBlockParam

/** 공고를 찾는 데 쓰는 Claude 모델 */
export const SEARCH_MODEL = 'claude-opus-5-5'

/** 웹 도구가 오래 걸려 답이 중간에 멈췄을 때 이어서 받는 최대 횟수 */
const MAX_RESUMES = 3

export interface SearchProgress {
  /** 지금까지 한 웹 검색 횟수 */
  searches: number
  /** 지금까지 열어 본 페이지 수 */
  pages: number
}

export interface SearchRequest {
  apiKey: string
  category: string
  today: Date
  /** 사용자가 중단을 누르면 요청을 끊는다. */
  signal?: AbortSignal
  onProgress?: (progress: SearchProgress) => void
  /** 테스트에서 네트워크 대신 쓸 fetch */
  fetch?: typeof globalThis.fetch
}

/** 찾지 못한 이유. message는 사용자에게 그대로 보여 주는 문장이다. */
export class SearchError extends Error {}

/**
 * 분야에 맞는 인턴 공고를 Claude가 사람인, 잡코리아, 링커리어에서 찾게 하고, 규격에 맞는 공고를 돌려준다.
 * Claude가 다른 사이트의 공고를 섞어 답해도 여기서 걸러, 세 사이트의 공고만 돌려준다.
 *
 * 이 앱에서 밖으로 나가는 요청은 여기뿐이다. 분야와 오늘 날짜만 Claude API로 보내고,
 * 내 정보와 답안은 보내지 않는다.
 */
export async function searchPostings(request: SearchRequest): Promise<ImportResult> {
  // SDK는 찾기를 누를 때만 내려받는다.
  const sdk = await import('@anthropic-ai/sdk')
  try {
    const text = await askClaude(request, sdk.default)
    const result = parsePostingsText(text)
    if (result === undefined) {
      throw new SearchError('공고를 찾지 못했습니다. 분야를 다르게 적어 다시 시도해 주세요.')
    }
    return keepFromSources(result)
  } catch (error) {
    throw error instanceof SearchError ? error : new SearchError(explain(error, sdk))
  }
}

/**
 * 웹 검색을 세 사이트로 묶어서 묻는다.
 *
 * 묶지 않고 검색어로만 사이트를 정하면 다른 사이트의 결과가 대부분이어서 검색 횟수를 헛되이 쓴다.
 * 다만 목록에 넣은 주소를 API가 받아 주지 않으면 요청 전체가 거절되므로(400), 그때는 묶지 않고 한 번 더 묻는다.
 * 그 경우에도 답에 섞인 다른 사이트의 공고는 keepFromSources가 걸러 낸다.
 */
async function askClaude(request: SearchRequest, Client: typeof Anthropic): Promise<string> {
  try {
    return await converse(request, Client, SOURCE_DOMAINS)
  } catch (error) {
    if (!(error instanceof Client.BadRequestError) || !/domain/i.test(error.message)) throw error
    return converse(request, Client, undefined)
  }
}

/** Claude와 한 번의 찾기를 끝까지 주고받는다. searchDomains를 주면 웹 검색 결과가 그 사이트의 것만 나온다. */
async function converse(
  request: SearchRequest,
  Client: typeof Anthropic,
  searchDomains: string[] | undefined,
): Promise<string> {
  const client = new Client({
    apiKey: request.apiKey,
    // 서버 없이 브라우저에서 사용자가 넣은 자기 키로 직접 부른다.
    dangerouslyAllowBrowser: true,
    fetch: request.fetch,
  })
  const messages: BetaMessageParam[] = [
    { role: 'user', content: buildSearchPrompt(request.category, request.today) },
  ]
  const progress: SearchProgress = { searches: 0, pages: 0 }
  let container: string | undefined

  for (let resumes = 0; ; resumes++) {
    const stream = client.beta.messages.stream(
      {
        model: SEARCH_MODEL,
        max_tokens: 32000,
        system: SEARCH_SYSTEM_PROMPT,
        output_config: { effort: 'medium' },
        tools: [
          {
            type: 'web_search_20260318',
            name: 'web_search',
            max_uses: SEARCH_LIMITS.searches,
            user_location: { type: 'approximate', country: 'KR', timezone: 'Asia/Seoul' },
            ...(searchDomains && { allowed_domains: searchDomains }),
          },
          // 페이지 열기는 묶지 않는다. 대화에 나온 주소만 열 수 있어서, 세 사이트로 묶은 검색 결과에서 출발하게 된다.
          {
            type: 'web_fetch_20260318',
            name: 'web_fetch',
            max_uses: SEARCH_LIMITS.pages,
            max_content_tokens: 8000,
          },
        ],
        // 안전 분류기가 요청을 잘못 거절하면 서버가 다른 모델로 다시 시도한다.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        messages,
        ...(container && { container }),
      },
      { signal: request.signal },
    )

    for await (const event of stream) {
      if (event.type !== 'content_block_start' || event.content_block.type !== 'server_tool_use') {
        continue
      }
      if (event.content_block.name === 'web_search') progress.searches++
      else if (event.content_block.name === 'web_fetch') progress.pages++
      else continue
      request.onProgress?.({ ...progress })
    }

    const message = await stream.finalMessage()
    container = message.container?.id ?? container

    switch (message.stop_reason) {
      case 'pause_turn':
        if (resumes >= MAX_RESUMES) {
          throw new SearchError('찾는 데 너무 오래 걸려 멈췄습니다. 분야를 좁혀 다시 시도해 주세요.')
        }
        // 받은 답을 그대로 붙여 다시 보내면 서버가 멈춘 곳부터 이어서 한다.
        messages.push({ role: 'assistant', content: echoable(message.content) })
        continue
      case 'refusal':
        throw new SearchError('Claude가 이 요청에는 답하지 않았습니다. 분야를 다르게 적어 다시 시도해 주세요.')
      case 'max_tokens':
      case 'model_context_window_exceeded':
        throw new SearchError('읽은 내용이 너무 많아 끝까지 정리하지 못했습니다. 분야를 좁혀 다시 시도해 주세요.')
      default:
        return message.content
          .filter((block) => block.type === 'text')
          .map((block) => block.text)
          .join('')
    }
  }
}

/**
 * 멈춘 답을 다시 보낼 때 넣을 수 있는 블록만 남긴다.
 *
 * 평소에는 받은 그대로 돌려보낸다. 도중에 다른 모델로 넘어간 답(fallback 블록이 있는 답)은
 * 넘어가기 전 모델의 생각과 끝나지 않은 도구 호출을 빼고 보내야 한다.
 */
export function echoable(content: BetaContentBlock[]): BetaContentBlockParam[] {
  const boundary = content.findLastIndex((block) => block.type === 'fallback')
  if (boundary === -1) return content

  const answered = new Set(
    content.flatMap((block) => ('tool_use_id' in block ? [block.tool_use_id] : [])),
  )
  return content.filter((block, index) => {
    if (index >= boundary) return true
    if (block.type === 'server_tool_use') return answered.has(block.id)
    return !['thinking', 'redacted_thinking', 'tool_use'].includes(block.type)
  })
}

function explain(error: unknown, sdk: typeof import('@anthropic-ai/sdk')): string {
  if (error instanceof sdk.APIUserAbortError) return '찾기를 중단했습니다.'
  if (error instanceof sdk.APIConnectionTimeoutError) {
    return '응답이 너무 오래 걸려 멈췄습니다. 잠시 뒤에 다시 시도해 주세요.'
  }
  if (error instanceof sdk.APIConnectionError) {
    return 'Claude API에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.'
  }
  if (!(error instanceof sdk.APIError)) {
    return '공고를 찾다가 문제가 생겼습니다. 다시 시도해 주세요.'
  }

  // 스트리밍 도중에 난 오류는 상태 코드가 없으므로 오류 종류를 먼저 본다.
  const kind = error.type ?? error.status
  if (kind === 'authentication_error' || kind === 401) {
    return 'API 키가 맞지 않습니다. 키를 지우고 다시 넣어 주세요.'
  }
  if (kind === 'billing_error' || kind === 402 || /credit balance/i.test(error.message)) {
    return 'API 사용 금액(크레딧)이 부족합니다. Claude 콘솔에서 충전한 뒤 다시 시도해 주세요.'
  }
  if (kind === 'permission_error' || kind === 403) {
    return '이 API 키로는 공고 찾기에 필요한 기능을 쓸 수 없습니다. Claude 콘솔에서 키의 권한과 웹 검색 사용 설정을 확인해 주세요.'
  }
  if (kind === 'rate_limit_error' || kind === 429) {
    return '짧은 시간에 요청이 너무 많았습니다. 1분쯤 뒤에 다시 시도해 주세요.'
  }
  if (kind === 'overloaded_error' || kind === 'api_error' || kind === 'timeout_error' || (error.status ?? 0) >= 500) {
    return 'Claude API가 지금 혼잡합니다. 잠시 뒤에 다시 시도해 주세요.'
  }
  // 미리 알아 둔 경우가 아니면 API가 알려 준 이유를 그대로 붙여, 무엇을 고쳐야 할지 찾을 수 있게 한다.
  const code = error.status ? ` (오류 코드 ${error.status})` : ''
  const reason = error.apiMessage ? ` API가 알려 준 이유: ${error.apiMessage}` : ''
  return `Claude API가 요청을 받아들이지 않았습니다${code}.${reason}`
}
