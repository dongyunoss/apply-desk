/**
 * 자동입력 확장 프로그램이 돌려주는 답.
 * pages에는 닿은 채용 사이트 페이지(프레임)마다 채운 항목 이름들이 들어 있다.
 */
export type FillAnswer = { ok: true; pages: string[][] } | { ok: false; error: string }

/** 확장 프로그램이 답하지 않고 시간이 지났을 때의 error 값 */
export const NO_ANSWER = 'timeout'

/** 확장 프로그램에서 온 답을 믿을 수 있는 모양으로 바꾼다. 모양이 다르면 실패로 본다. */
export function readFillAnswer(answer: unknown): FillAnswer {
  if (typeof answer !== 'object' || answer === null) return { ok: false, error: 'bad-answer' }
  const { ok, pages, error } = answer as { ok?: unknown; pages?: unknown; error?: unknown }
  if (ok === true && Array.isArray(pages)) {
    return {
      ok: true,
      pages: pages.map((page) => (Array.isArray(page) ? page.filter((label) => typeof label === 'string') : [])),
    }
  }
  return { ok: false, error: typeof error === 'string' && error !== '' ? error : 'bad-answer' }
}

/** 자동입력을 누른 뒤 보여 줄 문장. done은 채운 칸이 있다는 뜻이다. */
export function fillNotice(answer: FillAnswer): { done: boolean; text: string } {
  if (!answer.ok) {
    return {
      done: false,
      text:
        answer.error === NO_ANSWER
          ? '확장 프로그램이 답하지 않았습니다. 이 화면을 새로고침한 뒤 다시 눌러 보세요.'
          : `자동입력을 하지 못했습니다 (${answer.error}). 이 화면을 새로고침한 뒤 다시 눌러 보세요.`,
    }
  }
  if (answer.pages.length === 0) {
    return { done: false, text: '채용 사이트 페이지에 닿지 못했습니다. 페이지가 다 열린 뒤에 다시 눌러 보세요.' }
  }
  const labels = [...new Set(answer.pages.flat())]
  if (labels.length === 0) {
    return {
      done: false,
      text: '채용 사이트 페이지에서 이름이 맞는 빈 칸을 찾지 못했습니다. 지원서나 이력서를 쓰는 화면을 연 뒤 다시 누르세요.',
    }
  }
  return {
    done: true,
    text: `채용 사이트 페이지에 ${labels.join(', ')} 항목을 채웠습니다. 내용을 확인한 뒤 직접 제출하세요.`,
  }
}
