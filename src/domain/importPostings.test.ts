import { describe, expect, it } from 'vitest'
import { parsePostingsText } from './importPostings.ts'
import example from './posting.example.json'

const second = { ...example, url: 'https://careers.example.com/jobs/5678', company: '둘째컴퍼니' }

describe('parsePostingsText', () => {
  it('JSON 배열을 읽는다', () => {
    const result = parsePostingsText(JSON.stringify([example, second]))
    expect(result.postings.map((p) => p.company)).toEqual(['예시컴퍼니', '둘째컴퍼니'])
    expect(result.errors).toEqual([])
  })

  it('공고 하나짜리 객체도 읽는다', () => {
    expect(parsePostingsText(JSON.stringify(example)).postings).toHaveLength(1)
  })

  it('설명과 코드 블록 표시가 붙은 글에서 JSON만 꺼낸다', () => {
    const text = `공고 2개를 찾았습니다.\n\n\`\`\`json\n${JSON.stringify([example, second], null, 2)}\n\`\`\`\n\n더 찾아볼까요?`
    expect(parsePostingsText(text).postings).toHaveLength(2)
  })

  it('코드 블록 표시 없이 설명만 붙은 글도 읽는다', () => {
    const text = `결과입니다: ${JSON.stringify([example])} 이상입니다.`
    expect(parsePostingsText(text).postings).toHaveLength(1)
  })

  it('JSON이 없으면 오류를 알린다', () => {
    const result = parsePostingsText('공고를 찾지 못했습니다.')
    expect(result.postings).toEqual([])
    expect(result.errors).toHaveLength(1)
  })

  it('규격에 맞는 공고만 받고, 맞지 않는 공고는 몇 번째인지 알린다', () => {
    const broken = { ...second, deadline: '1월 15일' }
    const result = parsePostingsText(JSON.stringify([example, broken]))
    expect(result.postings.map((p) => p.company)).toEqual(['예시컴퍼니'])
    expect(result.errors).toEqual([
      '2번째 공고 (둘째컴퍼니): 마감일은 YYYY-MM-DD 형식의 날짜이거나 null이어야 합니다',
    ])
  })

  it('양식 항목의 오류는 몇 번째 항목인지 알린다', () => {
    const broken = { ...example, fields: [example.fields[0], { label: '자기소개', type: 'essay' }] }
    expect(parsePostingsText(JSON.stringify([broken])).errors).toEqual([
      '1번째 공고 (예시컴퍼니): 양식 항목 2번의 종류는 short 또는 long이어야 합니다',
    ])
  })

  it('같은 주소가 여러 번 나오면 마지막 것을 쓴다', () => {
    const updated = { ...example, title: '수정된 제목' }
    const result = parsePostingsText(JSON.stringify([example, updated]))
    expect(result.postings.map((p) => p.title)).toEqual(['수정된 제목'])
  })

  it('회사 이름, 공고 제목, 양식 항목 이름의 앞뒤 공백을 떼고 돌려준다', () => {
    const padded = {
      ...example,
      company: '  예시컴퍼니 ',
      title: '\t프론트엔드 인턴\n',
      fields: [{ label: ' 지원 동기 ', type: 'long', maxLength: 500 }],
    }
    const [posting] = parsePostingsText(JSON.stringify([padded])).postings
    expect(posting.company).toBe('예시컴퍼니')
    expect(posting.title).toBe('프론트엔드 인턴')
    expect(posting.fields[0].label).toBe('지원 동기')
  })

  it('공백뿐인 회사 이름, 공고 제목, 양식 항목 이름은 빈 값으로 보고 받지 않는다', () => {
    const blank = { ...example, company: '   ', title: ' ', fields: [{ label: '\t', type: 'short' }] }
    const result = parsePostingsText(JSON.stringify([blank]))
    expect(result.postings).toEqual([])
    expect(result.errors).toEqual([
      '1번째 공고: 회사 이름이 비어 있습니다',
      '1번째 공고: 공고 제목이 비어 있습니다',
      '1번째 공고: 양식 항목 1번의 항목 이름이 비어 있습니다',
    ])
  })
})

describe('규격에 맞지 않는 공고의 안내 문장', () => {
  const base = { url: 'https://example.com/jobs/1', company: '예시테크', title: '개발 인턴' }
  const withField = (field: unknown) => ({ ...base, fields: [field] })
  const without = (key: keyof typeof base) =>
    Object.fromEntries(Object.entries(base).filter(([name]) => name !== key))

  const cases: [name: string, posting: unknown, expected: string][] = [
    ['공고 제목이 없다', without('title'), '(예시테크): 공고 제목이 없습니다'],
    ['공고 제목이 null이다', { ...base, title: null }, '(예시테크): 공고 제목이 없습니다'],
    ['회사 이름이 빈 글이다', { ...base, company: '' }, ': 회사 이름이 비어 있습니다'],
    ['회사 이름이 없다', without('company'), ': 회사 이름이 없습니다'],
    ['회사 이름이 글이 아니다', { ...base, company: 123 }, ': 회사 이름은 따옴표로 감싼 글자여야 합니다'],
    ['원문 주소가 없다', without('url'), '(예시테크): 원문 주소가 없습니다'],
    [
      '원문 주소가 http(s)가 아니다',
      { ...base, url: 'ftp://example.com/jobs/1' },
      '(예시테크): 원문 주소는 http 또는 https 주소여야 합니다',
    ],
    [
      '마감일 형식이 다르다',
      { ...base, deadline: '2026/12/10' },
      '(예시테크): 마감일은 YYYY-MM-DD 형식의 날짜이거나 null이어야 합니다',
    ],
    [
      '마감일이 빈 글이다',
      { ...base, deadline: '' },
      '(예시테크): 마감일은 YYYY-MM-DD 형식의 날짜이거나 null이어야 합니다',
    ],
    [
      '양식 항목이 목록이 아니다',
      { ...base, fields: '성명, 연락처' },
      '(예시테크): 양식 항목은 [ ]로 묶은 목록이어야 합니다',
    ],
    [
      '양식 항목 하나가 묶음이 아니다',
      withField('성명'),
      '(예시테크): 양식 항목 1번은 항목 이름과 종류를 { }로 묶어 적어야 합니다',
    ],
    [
      '양식 항목의 종류가 다르다',
      withField({ label: '성명', type: 'text' }),
      '(예시테크): 양식 항목 1번의 종류는 short 또는 long이어야 합니다',
    ],
    ['양식 항목의 종류가 없다', withField({ label: '성명' }), '(예시테크): 양식 항목 1번의 종류가 없습니다'],
    [
      '양식 항목의 이름이 없다',
      withField({ type: 'short' }),
      '(예시테크): 양식 항목 1번의 항목 이름이 없습니다',
    ],
    [
      '글자 수 제한이 0 이하다',
      withField({ label: '지원동기', type: 'long', maxLength: 0 }),
      '(예시테크): 양식 항목 1번의 글자 수 제한은 1 이상의 정수여야 합니다',
    ],
    [
      '글자 수 제한이 소수다',
      withField({ label: '지원동기', type: 'long', maxLength: -1.5 }),
      '(예시테크): 양식 항목 1번의 글자 수 제한은 1 이상의 정수여야 합니다',
    ],
    [
      '글자 수 제한이 숫자가 아니다',
      withField({ label: '지원동기', type: 'long', maxLength: '500자' }),
      '(예시테크): 양식 항목 1번의 글자 수 제한은 따옴표 없이 숫자로 적어야 합니다',
    ],
    ['공고가 묶음이 아니다', 123, ': 공고는 원문 주소, 회사 이름, 공고 제목을 { }로 묶어 적어야 합니다'],
  ]

  it.each(cases)('%s', (_name, posting, expected) => {
    const result = parsePostingsText(JSON.stringify([posting]))
    expect(result.postings).toEqual([])
    expect(result.errors).toEqual([`1번째 공고${expected.startsWith(':') ? '' : ' '}${expected}`])
  })

  it('한 공고에 문제가 여럿이면 하나씩 모두 알리고, 다른 공고는 그대로 받는다', () => {
    const broken = { url: 'https://example.com/jobs/2', company: '가상소프트', deadline: '내일', fields: [{ label: '', type: 'text' }] }
    const result = parsePostingsText(JSON.stringify([base, broken]))
    expect(result.postings.map((p) => p.company)).toEqual(['예시테크'])
    expect(result.errors).toEqual([
      '2번째 공고 (가상소프트): 공고 제목이 없습니다',
      '2번째 공고 (가상소프트): 마감일은 YYYY-MM-DD 형식의 날짜이거나 null이어야 합니다',
      '2번째 공고 (가상소프트): 양식 항목 1번의 항목 이름이 비어 있습니다',
      '2번째 공고 (가상소프트): 양식 항목 1번의 종류는 short 또는 long이어야 합니다',
    ])
  })

  it('규격의 영문 항목 이름이나 개발 용어를 문장에 넣지 않는다', () => {
    const broken = [
      { company: '   ', deadline: 20261210, fields: [{ type: 'text', maxLength: '많이' }, 7] },
      { ...base, title: ['인턴'], fields: {} },
      null,
    ]
    const { errors } = parsePostingsText(JSON.stringify(broken))
    expect(errors.length).toBeGreaterThan(0)
    for (const error of errors) {
      expect(error).not.toMatch(/url|company|title|deadline|fields|label|type|maxLength|string|undefined|object|number/i)
    }
  })
})
