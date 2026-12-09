/**
 * 같은 뜻으로 보는 항목 이름 묶음. 각 묶음의 첫 이름이 대표 이름이다.
 * 공고 양식의 항목과 내 정보의 항목을 맞출 때 쓴다.
 */
const SYNONYM_GROUPS = [
  ['성명', '이름'],
  ['연락처', '휴대폰', '휴대전화', '전화번호'],
  ['이메일', 'E-mail', 'Email', '메일'],
  ['학교', '학교명', '대학교'],
  ['전공', '학과'],
]

const normalize = (label: string) => label.normalize('NFKC').replace(/\s+/g, '').toLowerCase()

const KEY_BY_NAME = new Map(
  SYNONYM_GROUPS.flatMap((group) => group.map((name) => [normalize(name), normalize(group[0])])),
)

/** 항목 이름을 비교용 키로 바꾼다. 공백과 대소문자를 무시하고, 비슷한 말은 같은 키가 된다. */
export function labelKey(label: string): string {
  const name = normalize(label)
  return KEY_BY_NAME.get(name) ?? name
}

/**
 * 이 이름과 같은 항목으로 보는 이름을 모두 비교용 글자로 돌려준다.
 * 채용 사이트의 칸 이름과 맞춰 볼 때 쓴다.
 */
export function sameNames(label: string): string[] {
  const name = normalize(label)
  const group = SYNONYM_GROUPS.find((names) => names.some((other) => normalize(other) === name))
  return group ? group.map(normalize) : [name]
}

/** 두 항목 이름을 같은 항목으로 볼지 판단한다. */
export function sameLabel(a: string, b: string): boolean {
  return labelKey(a) === labelKey(b)
}
