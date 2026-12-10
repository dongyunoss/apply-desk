/** AI 자동입력의 진행 상황과 결과를 화면에 보여 줄 문장으로 바꾼다. */

/** AI 자동입력의 진행 상황 하나 */
export type AgentProgress =
  /** Claude가 양식을 보고 판단하는 중. turn은 몇 번째 묻는 것인지다. */
  | { kind: 'thinking'; turn: number }
  /** 양식을 다시 읽음 */
  | { kind: 'looking' }
  /** 칸에 항목을 넣음. field는 칸의 이름이다. */
  | { kind: 'filled'; item: string; field: string }
  /** 칸에 Claude가 쓴 글을 넣음("Claude 앱처럼 채우기") */
  | { kind: 'wrote'; field: string }
  /** 칸에 항목을 넣지 못함 */
  | { kind: 'skipped'; item: string; field: string; reason: string }
  /** 선택지를 펼치는 버튼이나 칸을 누름 */
  | { kind: 'clicked'; target: string; ok: boolean }

/** 칸에 넣지 못한 이유를 풀어 쓴 말 */
const REASONS: Record<string, string> = {
  'already-filled': '이미 내용이 있음',
  'too-long': '칸에 들어갈 수 있는 글자 수보다 김',
  'no-matching-option': '맞는 선택지가 없음',
  'ambiguous-option': '맞는 선택지가 여럿임',
  'value-has-no-such-part': '내용이 그 칸에 맞는 모양이 아님',
  'not-a-number': '숫자만 받는 칸임',
  'read-only': '직접 적을 수 없는 칸임',
  'not-fillable': '채울 수 없는 칸임',
  'not-visible': '보이지 않는 칸임',
  'unknown-id': '칸을 찾을 수 없음',
  'no-such-item': '내 정보에 없는 항목임',
  'no-open-list': '선택지가 닫혀 있음',
  'step-limit-reached': '한 번에 하는 일의 수를 넘음',
}

const named = (name: string, fallback: string) => (name === '' ? fallback : `"${name}"`)

/** 진행 상황 한 줄 */
export function agentLogLine(event: AgentProgress): string {
  switch (event.kind) {
    case 'thinking':
      return event.turn === 1
        ? 'Claude가 양식을 보고 넣을 칸을 고르고 있습니다.'
        : `Claude가 결과를 보고 다음 할 일을 정하고 있습니다 (${event.turn}번째).`
    case 'looking':
      return '양식을 다시 읽었습니다.'
    case 'filled':
      return `${event.item} 항목을 ${named(event.field, '이름 없는')} 칸에 넣었습니다.`
    case 'wrote':
      return `${named(event.field, '이름 없는')} 칸을 채웠습니다.`
    case 'skipped':
      return `${event.item} 항목은 ${named(event.field, '이름 없는')} 칸에 넣지 못했습니다 (${REASONS[event.reason] ?? event.reason}).`
    case 'clicked':
      return event.ok
        ? `${named(event.target, '선택지를 펼치는 것')}을 눌렀습니다.`
        : `${named(event.target, '선택지를 펼치는 것')}은 누르지 않았습니다. 눌러도 되는지 알 수 없는 것입니다.`
  }
}

/** 채운 뒤 채용 사이트 페이지 위에 잠깐 띄우는 말. 내 정보의 내용은 담지 않는다. */
export const pageNote = (filled: string[]) =>
  `apply-desk 자동입력: ${filled.join(', ')} 항목을 채웠습니다. 내용을 확인한 뒤 직접 제출하세요.`

interface Outcome {
  filled: string[]
  finished: boolean
}

/** 끝난 뒤 보여 줄 문장. done은 채운 칸이 있다는 뜻이다. */
export function agentNotice(outcome: Outcome): { done: boolean; text: string } {
  const cut = outcome.finished ? '' : ' 정해 둔 횟수를 다 써서 여기까지만 했습니다.'
  if (outcome.filled.length === 0) {
    return {
      done: false,
      text: `AI가 채용 사이트 페이지에서 내 정보를 넣을 빈 칸을 찾지 못했습니다.${cut} 지원서나 이력서를 쓰는 화면을 연 뒤 다시 누르세요.`,
    }
  }
  return {
    done: true,
    text: `AI가 채용 사이트 페이지에 ${outcome.filled.join(', ')} 항목을 채웠습니다.${cut} 내용을 확인한 뒤 직접 제출하세요.`,
  }
}

/** 끝내지 못했을 때 보여 줄 문장. reason은 멈춘 이유이고 filled는 그때까지 채운 항목이다. */
export function agentFailure(reason: string, filled: string[]): string {
  if (filled.length === 0) return reason
  return `${reason} 그때까지 ${filled.join(', ')} 항목은 채웠으니 채용 사이트 페이지에서 확인하세요.`
}
