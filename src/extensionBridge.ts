import {
  AgentError,
  readPagesAnswer,
  readResults,
  readSnapshots,
  type AgentPages,
  type PagesAnswer,
} from './domain/agentPages.ts'
import type { AgentItem } from './domain/agentPrompt.ts'
import { isFormPage } from './domain/autoFill.ts'
import type { AutofillEntry } from './domain/autofillPage.ts'
import { NO_ANSWER, readFillAnswer, type FillAnswer } from './domain/extensionFill.ts'
import type { PageCommand, PageSnapshot } from './domain/pageAgent.ts'

/**
 * 자동입력 확장 프로그램과 말을 주고받는 곳.
 *
 * 웹 페이지는 확장 프로그램에 직접 닿을 수 없다. 확장 프로그램이 이 화면에 넣어 둔 스크립트(bridge.js)가
 * 이 화면의 window에 오가는 메시지를 듣고 확장 프로그램에 전해 준다.
 * 메시지는 이 화면 자신에게만 보내므로(같은 출처), 화면 안에 열린 채용 사이트 페이지는 받지 못한다.
 *
 * 여기서 "채용 사이트 페이지"는 이 화면 안에 열린 것과, 이 브라우저의 다른 탭이나 창에 열려 있는
 * 사람인, 잡코리아, 링커리어 페이지를 모두 가리킨다(확장 프로그램 1.2.0부터. 그 전에는 이 화면 안의 것만).
 * 1.3.0부터는 사용자가 하나씩 허용해 준 다른 사이트의 페이지도 든다.
 *
 * 1.4.0부터는 이 화면을 거치지 않는 길이 하나 더 있다. 사용자가 지원서가 열린 탭에서 확장 프로그램의 아이콘을 누르면
 * 확장 프로그램이 넣어 둔 내 정보의 사본으로 그 탭을 채운다. 그 사본은 여기서 보낸다(saveProfileCopy).
 * 1.5.0부터는 그때도 AI 자동입력을 할 수 있도록 Claude API 키의 사본도 여기서 보낸다(saveKeyCopy).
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

/** 확장 프로그램이 보내는 알림(name)을 들을 때마다 listener를 부른다. 듣기를 그만두는 함수를 돌려준다. */
function onNotice(name: string, listener: () => void): () => void {
  const listen = (event: MessageEvent) => {
    // 이 화면에 붙은 확장 프로그램의 스크립트가 보낸 알림만 받는다. 안에 열린 페이지가 보낸 것은 받지 않는다.
    if (event.source !== window || event.origin !== location.origin) return
    const data: unknown = event.data
    if (typeof data === 'object' && data !== null && (data as { applyDesk?: unknown }).applyDesk === name) listener()
  }
  window.addEventListener('message', listen)
  return () => window.removeEventListener('message', listen)
}

/**
 * 채용 사이트 페이지에 적는 칸이 새로 보일 때마다 listener를 부른다(확장 프로그램 1.2.0부터).
 * 알림에는 아무 내용도 실려 오지 않는다. 듣기를 그만두는 함수를 돌려준다.
 */
export function onPagesChanged(listener: () => void): () => void {
  return onNotice('page-changed', listener)
}

/**
 * 사용자가 허용해 준 사이트가 늘거나 줄 때마다 listener를 부른다(확장 프로그램 1.3.0부터).
 * 어느 사이트인지는 실려 오지 않는다. 듣기를 그만두는 함수를 돌려준다.
 */
export function onAccessChanged(listener: () => void): () => void {
  return onNotice('access-changed', listener)
}

/** 브라우저의 허용 창에 사용자가 답하기를 기다리는 시간 */
const ALLOW_TIMEOUT_MS = 120_000

const readAllowed = (answer: unknown): boolean | null => {
  if (typeof answer !== 'object' || answer === null) return null
  const { ok, allowed } = answer as { ok?: unknown; allowed?: unknown }
  return ok === true && typeof allowed === 'boolean' ? allowed : null
}

/**
 * 확장 프로그램이 이 사이트(site는 "https://사이트")에 닿아도 된다고 허용받았는지 묻는다(확장 프로그램 1.3.0부터).
 * 알 수 없으면 null.
 */
export async function siteAllowed(site: string): Promise<boolean | null> {
  return readAllowed(await ask('site', { origin: site }, TIMEOUT_MS))
}

/**
 * 확장 프로그램이 이 사이트에 닿아도 되는지 브라우저가 사용자에게 묻게 한다(확장 프로그램 1.3.0부터).
 * 사용자가 누른 직후에 불러야 브라우저가 묻는다. 이미 허용한 사이트면 묻지 않고 허용으로 끝난다.
 * 사용자가 허용하면 true, 거절하면 false, 묻지 못했거나 답을 받지 못했으면 null.
 */
export async function allowSite(site: string): Promise<boolean | null> {
  return readAllowed(await ask('allow', { origin: site }, ALLOW_TIMEOUT_MS))
}

/**
 * 지금의 내 정보를 확장 프로그램 안에 사본으로 넣어 둔다(확장 프로그램 1.4.0부터). 넣어 두었으면 true.
 * 사용자가 지원서가 열린 탭에서 확장 프로그램의 아이콘을 누르면, 이 화면이 닫혀 있어도 그 사본으로 칸을 채운다.
 * 사본은 이 브라우저의 확장 프로그램 저장소에만 있고 어디로도 보내지 않는다. entries가 비어 있으면 넣어 둔 것을 지운다.
 * agent는 AI 자동입력에 쓸 것이다. 항목의 이름과 종류(items)는 Claude에게 알려 주고, 이름별 내용(values)은 칸에 넣을 때만 쓴다.
 */
export async function saveProfileCopy(
  entries: AutofillEntry[],
  agent: { items: AgentItem[]; values: Record<string, string> },
): Promise<boolean> {
  return saved(await ask('profile', { entries, agent }, TIMEOUT_MS))
}

/**
 * 지금 넣어 둔 Claude API 키를 확장 프로그램 안에 사본으로 넣어 둔다(확장 프로그램 1.5.0부터). 빈 글이면 넣어 둔 것을 지운다.
 * 사용자가 지원서가 열린 탭에서 확장 프로그램의 아이콘을 누르면, 이 화면이 닫혀 있어도 확장 프로그램이 그 키로
 * Claude에게 양식을 보여 주고 칸을 채운다(AI 자동입력). 사본은 이 브라우저의 확장 프로그램 저장소에만 있고,
 * 확장 프로그램은 그 키를 Claude API로만 보낸다.
 */
export async function saveKeyCopy(apiKey: string): Promise<boolean> {
  return saved(await ask('key', { apiKey }, TIMEOUT_MS))
}

/** 확장 프로그램에 넣어 두는 참고 파일 하나 */
export interface ReferenceCopy {
  name: string
  text: string
}

/**
 * 양식 파일에 올려 둔 파일들의 글을 확장 프로그램 안에 참고 파일의 사본으로 넣어 둔다(확장 프로그램 1.6.0부터).
 * 아이콘을 눌러 채울 때 "Claude 앱처럼 채우기"가 켜져 있으면, 확장 프로그램이 내 정보의 내용과 이 글을
 * Claude에게 보여 주고 칸에 들어갈 글을 쓰게 한다. 사본은 이 브라우저의 확장 프로그램 저장소에만 있고,
 * 그 방식으로 채울 때 Claude API로만 간다. 비어 있으면 넣어 둔 것을 지운다.
 */
export async function saveReferencesCopy(references: ReferenceCopy[]): Promise<boolean> {
  return saved(await ask('references', { references }, TIMEOUT_MS))
}

const saved = (answer: unknown): boolean =>
  typeof answer === 'object' && answer !== null && (answer as { ok?: unknown }).ok === true

/**
 * 채용 사이트 페이지의 빈 칸 가운데 이름이 내 정보 항목과 같은 칸을 채워 달라고 확장 프로그램에 요청한다.
 * 확장 프로그램이 없거나 답하지 않으면 시간이 지난 뒤 실패로 끝난다.
 */
export async function fillEmbeddedPages(entries: AutofillEntry[], timeoutMs = TIMEOUT_MS): Promise<FillAnswer> {
  const answer = await ask('fill', { entries }, timeoutMs)
  return answer === undefined ? { ok: false, error: NO_ANSWER } : readFillAnswer(answer)
}

/** 채용 사이트 페이지에서 양식을 읽거나 칸을 채우는 명령을 실행해 달라고 확장 프로그램에 요청한다. */
export async function askEmbeddedPages(command: PageCommand, timeoutMs = TIMEOUT_MS): Promise<PagesAnswer> {
  const answer = await ask('agent', { command }, timeoutMs)
  return answer === undefined ? { ok: false, error: NO_ANSWER } : readPagesAnswer(answer)
}

/**
 * 지금 열려 있는 채용 사이트 페이지 가운데 지원서 칸이 있는 페이지의 양식을 읽는다. 읽지 못하면 null.
 * secrets(내 정보의 내용)가 들어 있는 글은 읽은 결과에서 빠진다.
 */
export async function lookAtForms(secrets: string[]): Promise<PageSnapshot[] | null> {
  const answer = await askEmbeddedPages({ kind: 'look', secrets })
  return answer.ok ? readSnapshots(answer.frames).filter(isFormPage) : null
}

/**
 * 방금 칸을 채운 채용 사이트 페이지 위에 text를 잠깐 띄운다. 다른 탭에 열린 지원서를 채웠을 때 그 탭에서 보인다.
 * text에는 내 정보의 내용을 담지 않는다.
 */
export async function tellPages(text: string): Promise<void> {
  await askEmbeddedPages({ kind: 'tell', text })
}

/**
 * AI 자동입력이 채용 사이트 페이지를 보고 만지는 손을 만든다.
 * values는 내 정보의 항목 이름별 내용이다. 확장 프로그램에만 건네고, 읽은 양식과 한 일의 결과에는 담기지 않는다.
 */
export function embeddedPages(values: Record<string, string>): AgentPages {
  const frames = async (command: PageCommand, timeoutMs: number) => {
    const answer = await askEmbeddedPages(command, timeoutMs)
    if (answer.ok) return answer.frames
    throw new AgentError(
      answer.error === NO_ANSWER
        ? '확장 프로그램이 답하지 않았습니다. 이 화면을 새로고침한 뒤 다시 눌러 보세요.'
        : `채용 사이트 페이지를 읽거나 채우지 못했습니다 (${answer.error}). 이 화면을 새로고침한 뒤 다시 눌러 보세요.`,
    )
  }
  return {
    // 검색창과 댓글 칸뿐인 공고 페이지는 양식으로 보지 않는다. 다른 탭에 열어 둔 공고까지 Claude에게 보여 줄 까닭이 없다.
    look: async () =>
      readSnapshots(await frames({ kind: 'look', secrets: Object.values(values) }, TIMEOUT_MS)).filter(isFormPage),
    act: async (steps, extra) => {
      const presses = steps.filter((step) => step.do !== 'fill').length
      const all = extra ? { ...values, ...extra } : values
      return readResults(await frames({ kind: 'act', steps, values: all }, TIMEOUT_MS + presses * PRESS_MS), steps.length)
    },
  }
}
