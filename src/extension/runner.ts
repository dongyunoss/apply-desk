// 맨 먼저 불러와야 한다. 아래의 모듈들이 zod로 모양을 정하기 전에 zod의 설정을 바꾼다.
import './jitless.ts'
import { agentFailure, agentLogLine, agentNotice, pageNote } from '../domain/agentNotice.ts'
import { AgentError, readResults, readSnapshots, type AgentPages } from '../domain/agentPages.ts'
import type { AgentItem, AgentMaterials } from '../domain/agentPrompt.ts'
import { freshFields, isFormPage, rememberFields } from '../domain/autoFill.ts'
import type { PageCommand, PageSnapshot } from '../domain/pageAgent.ts'
import { runFormAgent } from '../formAgent.ts'

/**
 * 자동입력 확장 프로그램 안에서 AI 자동입력을 돌리는 곳.
 *
 * 사용자가 지원서가 열린 탭에서 확장 프로그램의 아이콘을 누르면, apply-desk 화면이 닫혀 있어도
 * 확장 프로그램의 배경 스크립트(background.js)가 이 코드로 Claude에게 그 탭의 양식을 보여 주고 칸을 채운다.
 * 앱의 지원하기 화면이 쓰는 것과 같은 코드(runFormAgent)라서, Claude에게 가는 것과 가지 않는 것, 하지 않는 일이 같다.
 * 양식의 생김새와 내 정보의 항목 이름만 Claude에게 가고, 항목의 내용은 페이지에 넣을 때만 쓴다. 제출은 하지 않는다.
 * 다만 사용자가 "Claude 앱처럼 채우기"를 켜 두었으면(materials) 내 정보의 내용과 참고 파일의 글도 Claude에게 간다.
 *
 * 이 파일은 그것이 쓰는 모듈과 함께 스크립트 하나(runner.js)로 묶여 확장 프로그램에 들어간다(vite.config.ts의 iifeText).
 * 배경 스크립트에서는 `applyDeskRunner.run(...)`처럼 부른다. 브라우저의 확장 프로그램 기능(chrome.*)은 여기서 쓰지 않는다.
 * 탭의 페이지를 읽고 만지는 일은 배경 스크립트가 건네준 frames 함수가 한다.
 */

export interface RunnerRequest {
  apiKey: string
  /** 내 정보 항목의 이름과 내용의 종류 */
  items: AgentItem[]
  /** 항목 이름별 내용. 페이지에 넣을 때만 쓰고 Claude에게 보내지 않는다. */
  values: Record<string, string>
  /**
   * 있으면 "Claude 앱처럼 채우기"다. 내 정보의 내용과 참고 파일의 글을 Claude에게 보여 주고 칸에 들어갈 글을 쓰게 한다.
   * 사용자가 켜 두었을 때만 배경 스크립트가 넣는다.
   */
  materials?: AgentMaterials
  /** 탭의 페이지(프레임)들에서 명령을 실행하고, 페이지마다 돌려준 것을 모아 준다. */
  frames: (command: PageCommand) => Promise<unknown[]>
  /** 사용자가 중단을 누르면 멈춘다. */
  signal?: AbortSignal
  /** 진행 상황 한 줄 */
  onLine?: (line: string) => void
  /** 테스트에서 네트워크 대신 쓸 fetch */
  fetch?: typeof globalThis.fetch
}

export interface RunnerOutcome {
  /** 끝까지 했는지. 거짓이면 text가 멈춘 까닭이다. */
  ok: boolean
  /** 칸에 넣은 항목의 이름 */
  filled: string[]
  /** 사용자에게 보여 줄 문장 */
  text: string
  /** Claude가 마지막에 남긴 정리. 없으면 빈 글. */
  summary: string
}

/** 이미 본 칸으로 적어 두는 개수의 한도 */
const MAX_SEEN = 2000

const UNREACHABLE =
  '지원서가 열린 탭에 닿지 못했습니다. 탭이 다른 사이트로 넘어갔거나 닫혔으면, 지원서가 열린 탭에서 아이콘을 다시 눌러 주세요.'

/** 읽은 것 가운데 지원서 칸이 있는 페이지들. 검색창과 댓글 칸뿐인 페이지, 로그인 화면은 뺀다. */
const forms = (frames: unknown[]): PageSnapshot[] => readSnapshots(frames).filter(isFormPage)

/** 읽은 양식에서, 아직 본 적 없는 비어 있는 지원서 칸의 개수. seen은 remember가 돌려준 것이다. */
export function fresh(frames: unknown[], seen: string[]): number {
  return freshFields(forms(frames), new Set(seen)).length
}

/** 읽은 양식의 칸을 모두 본 것으로 적어 돌려준다. 같은 칸 때문에 Claude를 다시 부르지 않게 하려는 것이다. */
export function remember(frames: unknown[], seen: string[]): string[] {
  const all = new Set(seen)
  rememberFields(forms(frames), all)
  return [...all].slice(-MAX_SEEN)
}

/** 채운 뒤 페이지 위에 잠깐 띄우는 말. 내 정보의 내용은 담지 않는다. */
export function note(filled: string[]): string {
  return pageNote(filled)
}

/** Claude가 탭의 양식을 보고 내 정보를 알맞은 칸에 넣게 한다. 실패해도 던지지 않고 까닭을 text에 담아 돌려준다. */
export async function run(request: RunnerRequest): Promise<RunnerOutcome> {
  const frames = async (command: PageCommand) => {
    try {
      return await request.frames(command)
    } catch {
      throw new AgentError(UNREACHABLE)
    }
  }
  const pages: AgentPages = {
    // Claude 앱처럼 채울 때는 내 정보의 내용을 Claude가 이미 보므로, 읽은 양식에서 그 내용이 든 글을 빼지 않는다.
    look: async () => forms(await frames({ kind: 'look', secrets: request.materials ? [] : Object.values(request.values) })),
    act: async (steps, extra) =>
      readResults(
        await frames({ kind: 'act', steps, values: extra ? { ...request.values, ...extra } : request.values }),
        steps.length,
      ),
  }
  const filled = new Set<string>()
  try {
    const outcome = await runFormAgent({
      apiKey: request.apiKey,
      items: request.items,
      materials: request.materials,
      pages,
      signal: request.signal,
      // 배경 스크립트는 답이 오래 걸리는 요청을 기다리지 못하므로 흘려받는다.
      stream: true,
      fetch: request.fetch,
      onProgress: (event) => {
        if (event.kind === 'filled') filled.add(event.item)
        if (event.kind === 'wrote') filled.add(event.field === '' ? 'Claude가 쓴 글' : event.field)
        request.onLine?.(agentLogLine(event))
      },
    })
    return { ok: true, filled: outcome.filled, text: agentNotice(outcome).text, summary: outcome.summary }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'AI 자동입력을 하다가 문제가 생겼습니다.'
    return { ok: false, filled: [...filled], text: agentFailure(reason, [...filled]), summary: '' }
  }
}
