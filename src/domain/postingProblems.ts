/**
 * 규격에 맞지 않는 공고의 문제를 사용자가 읽을 문장으로 바꾼다.
 *
 * 검증 라이브러리가 만든 오류 문장에는 개발 용어가 섞여 있어서 쓰지 않는다.
 * 어느 항목이 문제인지(path)와 실제로 들어온 값만 보고 문장을 직접 만든다.
 */

/** 규격의 항목 이름을 화면에 보여 줄 말로 바꾼다. */
const NAMES: Record<string, string> = {
  url: '원문 주소',
  company: '회사 이름',
  title: '공고 제목',
  deadline: '마감일',
  fields: '양식 항목',
  label: '항목 이름',
  type: '종류',
  maxLength: '글자 수 제한',
}

/**
 * @param item 붙여넣은 공고 하나
 * @param path 문제가 있는 값의 위치. 예: ['title'], ['fields', 0, 'type']
 */
export function explainProblem(item: unknown, path: PropertyKey[]): string {
  const key = path.at(-1)
  if (key === undefined) return '공고는 원문 주소, 회사 이름, 공고 제목을 { }로 묶어 적어야 합니다'
  if (typeof key === 'number') return `양식 항목 ${key + 1}번은 항목 이름과 종류를 { }로 묶어 적어야 합니다`

  const value = valueAt(item, path)
  const missing = value === undefined || value === null
  // 양식 항목 안의 값이면 "양식 항목 2번의 종류"처럼 몇 번째 항목인지 붙인다.
  const index = path.at(-2)
  const name = `${typeof index === 'number' ? `양식 항목 ${index + 1}번의 ` : ''}${NAMES[String(key)] ?? String(key)}`
  const subject = attach(name, '이', '가')
  const topic = attach(name, '은', '는')

  switch (key) {
    case 'company':
    case 'title':
    case 'label':
      if (missing) return `${subject} 없습니다`
      if (typeof value === 'string') return `${subject} 비어 있습니다`
      return `${topic} 따옴표로 감싼 글자여야 합니다`
    case 'url':
      return missing ? `${subject} 없습니다` : `${topic} http 또는 https 주소여야 합니다`
    case 'deadline':
      return `${topic} YYYY-MM-DD 형식의 날짜이거나 null이어야 합니다`
    case 'fields':
      return `${topic} [ ]로 묶은 목록이어야 합니다`
    case 'type':
      return missing ? `${subject} 없습니다` : `${topic} short 또는 long이어야 합니다`
    case 'maxLength':
      return typeof value === 'number'
        ? `${topic} 1 이상의 정수여야 합니다`
        : `${topic} 따옴표 없이 숫자로 적어야 합니다`
    default:
      return `${topic} 올바른 값이 아닙니다`
  }
}

function valueAt(item: unknown, path: PropertyKey[]): unknown {
  return path.reduce<unknown>(
    (current, key) => (current == null ? undefined : (current as Record<PropertyKey, unknown>)[key]),
    item,
  )
}

/** 마지막 글자에 받침이 있으면 withFinal을, 없으면 withoutFinal을 붙인다. 예: 제목+이, 종류+가 */
function attach(word: string, withFinal: string, withoutFinal: string): string {
  const offset = word.charCodeAt(word.length - 1) - 0xac00
  const hasFinal = offset >= 0 && offset <= 11171 && offset % 28 !== 0
  return word + (hasFinal ? withFinal : withoutFinal)
}
