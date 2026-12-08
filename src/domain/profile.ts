import { labelKey } from './labels.ts'

/** 내 정보의 항목 하나. */
export interface ProfileItem {
  id: string
  label: string
  /** short: 한 줄, long: 서술형 */
  type: 'short' | 'long'
  value: string
}

/** 처음부터 놓여 있는 기본 항목. 이름과 종류는 바꿀 수 없고 지울 수 없다. */
export const DEFAULT_ITEMS: ProfileItem[] = [
  { id: 'name', label: '성명', type: 'short', value: '' },
  { id: 'phone', label: '연락처', type: 'short', value: '' },
  { id: 'email', label: '이메일', type: 'short', value: '' },
  { id: 'school', label: '학교', type: 'short', value: '' },
  { id: 'major', label: '전공', type: 'short', value: '' },
]

export function isDefaultItem(item: ProfileItem): boolean {
  return DEFAULT_ITEMS.some((d) => d.id === item.id)
}

/**
 * 저장을 막는 문제를 항목 id별 문장으로 돌려준다. 문제가 없으면 빈 객체.
 *
 * 이름이 겹치는지는 답안을 채울 때와 같은 기준(공백·대소문자 무시, 비슷한 말 포함)으로
 * 본다. 그래야 양식 항목 하나에 내 정보 항목이 둘 맞는 일이 생기지 않는다.
 */
export function validateProfile(items: ProfileItem[]): Record<string, string> {
  const errors: Record<string, string> = {}
  const seen = new Map<string, string>()

  for (const item of items) {
    const label = item.label.trim()
    if (!label) {
      errors[item.id] = '항목 이름을 입력해 주세요.'
      continue
    }
    const key = labelKey(label)
    const earlier = seen.get(key)
    if (earlier === undefined) {
      seen.set(key, label)
    } else if (earlier === label) {
      errors[item.id] = `'${label}' 항목이 이미 있습니다.`
    } else {
      errors[item.id] = `'${label}' 항목은 이미 있는 '${earlier}' 항목과 같은 항목으로 봅니다.`
    }
  }
  return errors
}
