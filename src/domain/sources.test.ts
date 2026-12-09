import { describe, expect, it } from 'vitest'
import type { Posting } from './posting.ts'
import { keepFromSources, sourceName } from './sources.ts'

describe('sourceName', () => {
  it.each([
    ['https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1', '사람인'],
    ['https://m.saramin.co.kr/job-search/view?rec_idx=1', '사람인'],
    ['https://www.jobkorea.co.kr/Recruit/GI_Read/1', '잡코리아'],
    ['https://m.jobkorea.co.kr/Recruit/GI_Read/1', '잡코리아'],
    ['https://linkareer.com/activity/1', '링커리어'],
    ['https://LINKAREER.com/activity/1', '링커리어'],
  ])('%s 는 %s', (url, name) => {
    expect(sourceName(url)).toBe(name)
  })

  it.each([
    'https://careers.example.com/jobs/1',
    'https://saramin.co.kr.example.com/jobs/1',
    'https://notsaramin.co.kr/jobs/1',
    'https://example.com/?from=linkareer.com',
    '주소가 아닌 글',
  ])('%s 는 세 사이트가 아니다', (url) => {
    expect(sourceName(url)).toBeUndefined()
  })
})

describe('keepFromSources', () => {
  const posting = (url: string, company: string): Posting => ({ url, company, title: '인턴', deadline: null, fields: [] })
  const saramin = posting('https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=1', '가상소프트')
  const linkareer = posting('https://linkareer.com/activity/1', '예시테크')
  const other = posting('https://careers.example.com/jobs/1', '샘플랩스')

  it('세 사이트의 공고만 남기고, 뺀 공고는 이유를 알린다', () => {
    expect(keepFromSources({ postings: [saramin, other, linkareer], errors: [] })).toEqual({
      postings: [saramin, linkareer],
      errors: [
        '샘플랩스 공고: 사람인, 잡코리아, 링커리어에 올라온 공고가 아니어서 저장하지 않았습니다 (careers.example.com)',
      ],
    })
  })

  it('이미 있던 오류 문장 뒤에 이유를 더한다', () => {
    const result = keepFromSources({ postings: [other], errors: ['2번째 공고: 공고 제목이 없습니다'] })
    expect(result.postings).toEqual([])
    expect(result.errors).toHaveLength(2)
    expect(result.errors[0]).toBe('2번째 공고: 공고 제목이 없습니다')
  })
})
