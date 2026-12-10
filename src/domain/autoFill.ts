import type { PageField, PageSnapshot } from './pageAgent.ts'

/**
 * 자동으로 채우기: 지원하기 화면을 열어 둔 동안 채용 사이트 페이지에 지원서 칸이 새로 보이면,
 * 누르지 않아도 채운다. 여기서는 "새로 보인 칸"이 무엇인지 정한다.
 *
 * 한 번 본 칸은 다시 세지 않는다. 채우고 난 칸은 물론이고, 넣을 내 정보가 없어 비워 둔 칸이나
 * 사용자가 일부러 지운 칸 때문에 같은 양식을 몇 번이고 다시 채우려 들지 않게 하려는 것이다.
 */

/** 새로 보인 빈 칸이 이만큼은 되어야 Claude를 부른다. 그보다 적으면 이름이 같은 칸만 채운다. */
export const AI_MIN_FIELDS = 2

/** 지원하기 화면을 한 번 열어 둔 동안 AI가 누르지 않아도 채우기를 시작하는 횟수의 한도. API 사용료가 끝없이 들지 않게 한다. */
export const MAX_AUTO_AI_RUNS = 10

/** 검색창, 댓글 칸처럼 지원서의 칸이 아닌 것의 이름 */
const NOT_A_FORM = /검색|댓글|search|keyword|query|comment|q&a/i

/**
 * 로그인 화면의 아이디 칸, 그림문자(보안문자) 칸, 인증번호 칸처럼 내 정보를 넣는 곳이 아닌 칸에 적힌 글.
 * 지원하려면 로그인 화면을 지나가야 하는데, 그 화면을 지원서로 보고 채우려 들거나 Claude를 부르지 않게 한다.
 */
const NOT_MY_INFO =
  /아이디|로그인|그림\s*문자|보안\s*문자|자동\s*입력\s*방지|인증\s*번호|인증\s*코드|captcha|log-?in|sign-?in|(^|[^a-z])id($|[^a-z])/i

/** 위와 같은 칸의 name 속성. 글과 달리 school_id 같은 이름이 흔하므로, 로그인 칸에 쓰는 이름만 본다. */
const NOT_MY_INFO_NAME = /^(user|login|member|mem|m)?[_-]?id$|^login|captcha/i

/**
 * 내 정보를 넣을 만한 지원서의 칸인지 본다. 공고 페이지의 검색창과 댓글 칸, 로그인 화면의 칸은 지원서의 칸이 아니다.
 * 이것은 페이지에 지원서가 있는지, 지원서 칸이 새로 보였는지를 가리는 데만 쓴다. 지원서가 있는 페이지에서는
 * 이런 칸도 그대로 Claude에게 보여 주고, 넣지 말지는 채우는 쪽이 정한다.
 */
function isFormField(field: PageField): boolean {
  if (field.inputType === 'search') return false
  const shown = [field.label, field.group ?? '', field.placeholder ?? ''].join(' ')
  if (NOT_MY_INFO.test(shown) || NOT_MY_INFO_NAME.test(field.name ?? '')) return false
  return !NOT_A_FORM.test(`${shown} ${field.name ?? ''}`)
}

/** 지원서의 칸이 하나라도 있는 페이지인지 본다. 검색창과 댓글 칸뿐인 공고 페이지, 로그인 화면은 양식으로 보지 않는다. */
export function isFormPage(page: PageSnapshot): boolean {
  return page.fields.some(isFormField)
}

/**
 * 칸의 id에서 그 칸이 있는 문서를 가리키는 앞부분을 떼어 낸다. id는 "문서-번호" 꼴이고,
 * 문서 부분은 페이지를 새로 열거나 다시 불러올 때마다 달라진다.
 */
const documentOf = (field: PageField) => field.id.slice(0, Math.max(0, field.id.lastIndexOf('-')))

/**
 * 칸마다 같은 문서 안에서는 다시 읽어도 같은 이름표를 붙인다. 문서, 종류, 이름으로 만든다.
 * 번호까지 쓰지 않는 것은, 페이지가 같은 칸을 다시 그려서 번호만 달라진 것을 새 칸으로 세지 않으려는 것이다.
 * 페이지를 새로 열면 문서가 달라지므로 같은 양식이라도 새 칸이 된다. 다시 불러와 비워진 지원서는 다시 채워야 하기 때문이다.
 * 같은 이름표가 또 나오면 몇 번째인지 붙여, 학력을 한 줄 더 늘린 것 같은 칸도 새 칸으로 센다.
 */
function keyed(pages: PageSnapshot[]): Array<{ key: string; field: PageField }> {
  const counts = new Map<string, number>()
  return pages.flatMap((page) =>
    page.fields.map((field) => {
      const base = [documentOf(field), field.kind, field.label, field.group ?? '', field.name ?? ''].join('|')
      const nth = counts.get(base) ?? 0
      counts.set(base, nth + 1)
      return { key: `${base}#${nth}`, field }
    }),
  )
}

/** 아직 본 적 없는, 비어 있는 지원서 칸들 */
export function freshFields(pages: PageSnapshot[], seen: ReadonlySet<string>): PageField[] {
  return keyed(pages)
    .filter(({ key, field }) => !field.filled && isFormField(field) && !seen.has(key))
    .map(({ field }) => field)
}

/** 지금 보이는 칸을 모두 본 것으로 적어 둔다. */
export function rememberFields(pages: PageSnapshot[], seen: Set<string>): void {
  for (const { key } of keyed(pages)) seen.add(key)
}
