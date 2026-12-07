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
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toContain('2번째 공고 (둘째컴퍼니): deadline')
  })

  it('양식 항목의 오류는 몇 번째 항목인지 알린다', () => {
    const broken = { ...example, fields: [example.fields[0], { label: '자기소개', type: 'essay' }] }
    expect(parsePostingsText(JSON.stringify([broken])).errors[0]).toContain('fields[2].type')
  })

  it('같은 주소가 여러 번 나오면 마지막 것을 쓴다', () => {
    const updated = { ...example, title: '수정된 제목' }
    const result = parsePostingsText(JSON.stringify([example, updated]))
    expect(result.postings.map((p) => p.title)).toEqual(['수정된 제목'])
  })
})
