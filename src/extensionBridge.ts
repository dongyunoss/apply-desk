import {
  AgentError,
  readPagesAnswer,
  readResults,
  readSnapshots,
  type AgentPages,
  type PagesAnswer,
} from './domain/agentPages.ts'
import type { AutofillEntry } from './domain/autofillPage.ts'
import { NO_ANSWER, readFillAnswer, type FillAnswer } from './domain/extensionFill.ts'
import type { PageCommand } from './domain/pageAgent.ts'

/**
 * 자동입력 확장 프로그램과 말을 주고받는 곳.
 *
 * 웹 페이지는 확장 프로그램에 직접 닿을 수 없다. 확장 프로그램이 이 화면에 넣어 둔 스크립트(bridge.js)가
 * 이 화면의 window에 오가는 메시지를 듣고 확장 프로그램에 전해 준다.
 * 메시지는 이 화면 자신에게만 보내므로(같은 출처), 화면 안에 열린 채용 사이트 페이지는 받지 못한다.
 */

/** 확장 프로그램이 이 화면에 붙어 있으면 그 버전, 없으면 null. */
export function extensionVersion(): string | null {
  return document.documentElement.dataset.applyDeskExtension ?? null
}

/** 확장 프로그램이 답하기를 기다리는 시간 */
const TIMEOUT_MS = 8000
/** 누르는 일 하나마다 더 기다려 주는 시간. 누른 뒤 선택지가 펼쳐지기를 페이지에서 기다리기 때문이다. */
const PRESS_MS = 1500

/**
 * 확장 프로그램에 요청을 보내고 답을 기다린다. name은 요청의 이름("fill", "agent")이고 body는 같이 보낼 것이다.
 * 확장 프로그램이 없거나 답하지 않으면 시간이 지난 뒤 undefined로 끝난다.
 */
function ask(name: string, body: object, timeoutMs: number): Promise<unknown> {
  return new Promise((resolve) => {
    const id = crypto.randomUUID()
    const finish = (answer: unknown) => {
      clearTimeout(timer)
      window.removeEventListener('message', listen)
      resolve(answer)
    }
    const listen = (event: MessageEvent) => {
      // 이 화면에 붙은 확장 프로그램의 스크립트가 보낸 답만 받는다.
      if (event.source !== window || event.origin !== location.origin) return
      const data: unknown = event.data
      if (typeof data !== 'object' || data === null) return
      const { applyDesk, id: answered, answer } = data as { applyDesk?: unknown; id?: unknown; answer?: unknown }
      if (applyDesk !== `${name}-result` || answered !== id) return
      finish(answer ?? null)
    }
    const timer = setTimeout(() => finish(undefined), timeoutMs)
    window.addEventListener('message', listen)
    window.postMessage({ applyDesk: `${name}-request`, id, ...body }, location.origin)
  })
}

/**
 * 이 화면 안에 열린 채용 사이트 페이지의 빈 칸을 채워 달라고 확장 프로그램에 요청한다.
 * 확장 프로그램이 없거나 답하지 않으면 시간이 지난 뒤 실패로 끝난다.
 */
export async function fillEmbeddedPages(entries: AutofillEntry[], timeoutMs = TIMEOUT_MS): Promise<FillAnswer> {
  const answer = await ask('fill', { entries }, timeoutMs)
  return answer === undefined ? { ok: false, error: NO_ANSWER } : readFillAnswer(answer)
}

/** 이 화면 안에 열린 채용 사이트 페이지에서 AI 자동입력의 명령을 실행해 달라고 확장 프로그램에 요청한다. */
export async function askEmbeddedPages(command: PageCommand, timeoutMs = TIMEOUT_MS): Promise<PagesAnswer> {
  const answer = await ask('agent', { command }, timeoutMs)
  return answer === undefined ? { ok: false, error: NO_ANSWER } : readPagesAnswer(answer)
}

/**
 * AI 자동입력이 이 화면 안에 열린 채용 사이트 페이지를 보고 만지는 손을 만든다.
 * values는 내 정보의 항목 이름별 내용이다. 확장 프로그램에만 건네고, 읽은 양식과 한 일의 결과에는 담기지 않는다.
 */
export function embeddedPages(values: Record<string, string>): AgentPages {
  const frames = async (command: PageCommand, timeoutMs: number) => {
    const answer = await askEmbeddedPages(command, timeoutMs)
    if (answer.ok) return answer.frames
    throw new AgentError(
      answer.error === NO_ANSWER
        ? '확장 프로그램이 답하지 않았습니다. 이 화면을 새로고침한 뒤 다시 눌러 보세요.'
        : `왼쪽 페이지를 읽거나 채우지 못했습니다 (${answer.error}). 이 화면을 새로고침한 뒤 다시 눌러 보세요.`,
    )
  }
  return {
    look: async () => readSnapshots(await frames({ kind: 'look', secrets: Object.values(values) }, TIMEOUT_MS)),
    act: async (steps) => {
      const presses = steps.filter((step) => step.do !== 'fill').length
      return readResults(await frames({ kind: 'act', steps, values }, TIMEOUT_MS + presses * PRESS_MS), steps.length)
    },
  }
}
