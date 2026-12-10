import { sameNames } from '../profile/labels.ts'
import type { ProfileItem } from '../profile/profile.ts'

/** 양식에 채울 내용 하나. 내 정보의 항목 하나에서 나온다. */
export interface AutofillEntry {
  /** 내 정보의 항목 이름. 결과를 알릴 때 보여 준다. */
  label: string
  /** 이 항목으로 보는 칸 이름들. 공백 없이 소문자로 적는다. */
  names: string[]
  value: string
}

/** 내 정보에서 내용이 있는 항목만 골라, 양식 파일에 채울 내용으로 바꾼다. */
export function buildAutofillEntries(profile: ProfileItem[]): AutofillEntry[] {
  return profile
    .filter((item) => item.label.trim() !== '' && item.value.trim() !== '')
    .map((item) => ({ label: item.label.trim(), names: sameNames(item.label), value: item.value }))
}

/**
 * Claude에게 알려 주는 내 정보 항목 하나. 이름과 내용의 종류뿐이고, 내용은 없다.
 * 종류는 날짜를 연·월·일 칸에 나눠 넣을 수 있는지 같은 것을 Claude가 판단하는 데 쓴다.
 */
export interface AgentItem {
  name: string
  kind: 'text' | 'long_text' | 'date' | 'year_month' | 'phone' | 'email'
}

function kindOf(item: ProfileItem): AgentItem['kind'] {
  const value = item.value.trim()
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return 'email'

  // 학번처럼 숫자만 여덟 자리인 내용을 날짜로 보지 않도록, 월과 일이 있을 수 있는 숫자인지도 본다.
  const date =
    /^(?:19|20)\d{2}[\s.\-/년]{1,3}(\d{1,2})[\s.\-/월]{1,3}(\d{1,2})일?$/.exec(value) ??
    /^(?:19|20)\d{2}(\d{2})(\d{2})$/.exec(value)
  if (date && isBetween(date[1], 1, 12) && isBetween(date[2], 1, 31)) return 'date'
  const yearMonth = /^(?:19|20)\d{2}[\s.\-/년]{1,3}(\d{1,2})월?$/.exec(value)
  if (yearMonth && isBetween(yearMonth[1], 1, 12)) return 'year_month'

  const digits = value.replace(/\D/g, '')
  if (/^\+?[\d\s\-()]+$/.test(value) && digits.length >= 9 && digits.length <= 12) return 'phone'
  return item.type === 'long' ? 'long_text' : 'text'
}

const isBetween = (digits: string, low: number, high: number) => Number(digits) >= low && Number(digits) <= high

/**
 * 내 정보에서 내용이 있는 항목을 골라, Claude에게 알려 줄 것(items)과 브라우저에만 둘 것(values)으로 나눈다.
 * 항목 이름만 보내는 방식에서는 values를 Claude에게 보내지 않고, 이 브라우저가 칸에 넣을 때만 쓴다.
 */
export function agentItems(profile: ProfileItem[]): { items: AgentItem[]; values: Record<string, string> } {
  const items: AgentItem[] = []
  const values: Record<string, string> = {}
  for (const item of profile) {
    const name = item.label.trim()
    if (name === '' || item.value.trim() === '' || Object.hasOwn(values, name)) continue
    items.push({ name, kind: kindOf(item) })
    values[name] = item.value
  }
  return { items, values }
}
