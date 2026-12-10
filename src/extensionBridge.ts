import type { AutofillEntry } from './domain/autofillPage.ts'
import { NO_ANSWER, readFillAnswer, type FillAnswer } from './domain/extensionFill.ts'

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

/**
 * 이 화면 안에 열린 채용 사이트 페이지의 빈 칸을 채워 달라고 확장 프로그램에 요청한다.
 * 확장 프로그램이 없거나 답하지 않으면 시간이 지난 뒤 실패로 끝난다.
 */
export function fillEmbeddedPages(entries: AutofillEntry[], timeoutMs = TIMEOUT_MS): Promise<FillAnswer> {
  return new Promise((resolve) => {
    const id = crypto.randomUUID()
    const finish = (answer: FillAnswer) => {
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
      if (applyDesk !== 'fill-result' || answered !== id) return
      finish(readFillAnswer(answer))
    }
    const timer = setTimeout(() => finish({ ok: false, error: NO_ANSWER }), timeoutMs)
    window.addEventListener('message', listen)
    window.postMessage({ applyDesk: 'fill-request', id, entries }, location.origin)
  })
}
