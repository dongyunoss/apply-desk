import { sameLabel } from './labels.ts'
import type { ProfileItem } from './profile.ts'

export interface ResolvedAnswer {
  value: string
  /** override: 이 공고용으로 고친 내용, profile: 내 정보에서 채운 내용, empty: 채울 내용 없음 */
  source: 'override' | 'profile' | 'empty'
  /** 이름이 맞는 내 정보 항목. 없으면 undefined */
  profileItem?: ProfileItem
}

/**
 * 양식 항목 하나에 넣을 답을 정한다.
 * 이 공고용으로 고친 내용이 있으면 그것을, 없으면 내 정보에서 이름이 같은 항목의 내용을 쓴다.
 */
export function resolveAnswer(
  fieldLabel: string,
  profile: ProfileItem[],
  overrides: Record<string, string>,
): ResolvedAnswer {
  const profileItem = profile.find((item) => sameLabel(item.label, fieldLabel))
  const override = overrides[fieldLabel]
  if (override !== undefined) return { value: override, source: 'override', profileItem }
  if (profileItem?.value.trim()) return { value: profileItem.value, source: 'profile', profileItem }
  return { value: '', source: 'empty', profileItem }
}

/** 글자 수를 센다. 공백과 줄바꿈도 한 글자로 세고, 이모지 같은 글자도 한 글자로 센다. */
export function countChars(text: string): number {
  return [...text.replace(/\r\n/g, '\n')].length
}
