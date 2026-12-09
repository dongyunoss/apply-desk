import { sameLabel } from './labels.ts'
import type { ProfileItem } from './profile.ts'

export interface ResolvedAnswer {
  value: string
  /**
   * override: 이 공고용으로 고친 내용, profile: 자동입력으로 내 정보에서 채운 내용,
   * empty: 자동입력을 했지만 채울 내용 없음, waiting: 아직 자동입력을 하지 않아 비어 있음
   */
  source: 'override' | 'profile' | 'empty' | 'waiting'
  /** 이름이 맞는 내 정보 항목. 없으면 undefined */
  profileItem?: ProfileItem
}

/**
 * 양식 항목 하나에 넣을 답을 정한다.
 * 이 공고용으로 고친 내용이 있으면 그것을 쓴다. 없으면, 이 공고에서 자동입력을 한 뒤에만
 * 내 정보에서 이름이 같은 항목의 내용을 쓴다.
 */
export function resolveAnswer(
  fieldLabel: string,
  profile: ProfileItem[],
  overrides: Record<string, string>,
  autofilled: boolean,
): ResolvedAnswer {
  const profileItem = profile.find((item) => sameLabel(item.label, fieldLabel))
  const override = overrides[fieldLabel]
  if (override !== undefined) return { value: override, source: 'override', profileItem }
  if (!autofilled) return { value: '', source: 'waiting', profileItem }
  if (profileItem?.value.trim()) return { value: profileItem.value, source: 'profile', profileItem }
  return { value: '', source: 'empty', profileItem }
}

/** 자동입력을 하면 양식 항목 중 어느 것이 채워지고 어느 것이 비는지 사용자에게 알려 줄 문장을 만든다. */
export function describeAutofill(
  fieldLabels: string[],
  profile: ProfileItem[],
  overrides: Record<string, string>,
): string {
  const empty = fieldLabels.filter((label) => resolveAnswer(label, profile, overrides, true).value === '')
  const total = fieldLabels.length
  if (empty.length === 0) return `양식 ${total}항목을 모두 채웠습니다.`
  const missing = `내 정보에 없어서 비워 둔 항목: ${empty.join(', ')}`
  if (empty.length === total) return `채울 수 있는 항목이 없습니다. ${missing}`
  return `양식 ${total}항목 중 ${total - empty.length}개를 채웠습니다. ${missing}`
}

/** 글자 수를 센다. 공백과 줄바꿈도 한 글자로 세고, 이모지 같은 글자도 한 글자로 센다. */
export function countChars(text: string): number {
  return [...text.replace(/\r\n/g, '\n')].length
}
