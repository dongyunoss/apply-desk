import { fillFormOnPage, type AutofillEntry } from './autofillPage.ts'
import { sameNames } from './labels.ts'
import type { ProfileItem } from './profile.ts'

/** 내 정보에서 내용이 있는 항목만 골라, 채용 사이트에서 채울 내용으로 바꾼다. */
export function buildAutofillEntries(profile: ProfileItem[]): AutofillEntry[] {
  return profile
    .filter((item) => item.label.trim() !== '' && item.value.trim() !== '')
    .map((item) => ({ label: item.label.trim(), names: sameNames(item.label), value: item.value }))
}

/**
 * 즐겨찾기 막대에 끌어다 놓는 "자동입력" 버튼의 주소를 만든다.
 *
 * 웹앱은 다른 사이트의 화면을 건드릴 수 없다. 그래서 채우는 함수와 내 정보를 javascript: 주소
 * 하나에 담아 두고, 사용자가 채용 사이트에서 그 즐겨찾기를 누르면 그 페이지 안에서 실행되게 한다.
 * 내 정보는 주소 안에만 들어가고 어디로도 보내지 않는다.
 */
export function buildAutofillBookmarklet(profile: ProfileItem[]): string {
  const script = `void (${fillFormOnPage.toString()})(${JSON.stringify(buildAutofillEntries(profile))})`
  return `javascript:${encodeURIComponent(script)}`
}
