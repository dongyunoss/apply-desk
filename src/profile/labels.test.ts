import { describe, expect, it } from 'vitest'
import { sameLabel, sameNames } from './labels.ts'

describe('sameLabel', () => {
  it('같은 이름은 같은 항목이다', () => {
    expect(sameLabel('지원동기', '지원동기')).toBe(true)
  })

  it('공백을 무시한다', () => {
    expect(sameLabel('지원 동기', '지원동기')).toBe(true)
    expect(sameLabel('  자기소개 ', '자기 소개')).toBe(true)
  })

  it('대소문자를 무시한다', () => {
    expect(sameLabel('GitHub 주소', 'github 주소')).toBe(true)
  })

  it.each([
    ['성명', '이름'],
    ['연락처', '휴대폰'],
    ['연락처', '휴대전화'],
    ['연락처', '전화번호'],
    ['휴대폰', '전화번호'],
    ['이메일', 'E-mail'],
    ['이메일', 'e-mail'],
    ['이메일', '메일'],
    ['학교', '학교명'],
    ['학교', '대학교'],
    ['전공', '학과'],
  ])('비슷한 말 %s와 %s는 같은 항목이다', (a, b) => {
    expect(sameLabel(a, b)).toBe(true)
    expect(sameLabel(b, a)).toBe(true)
  })

  it('다른 묶음의 이름은 다른 항목이다', () => {
    expect(sameLabel('성명', '학교')).toBe(false)
    expect(sameLabel('전공', '학교')).toBe(false)
  })

  it('일부만 겹치는 이름은 다른 항목이다', () => {
    expect(sameLabel('지원동기', '지원동기 및 포부')).toBe(false)
    expect(sameLabel('학교', '학교 소재지')).toBe(false)
  })
})

describe('sameNames', () => {
  it('비슷한 말 묶음에 든 이름이면 묶음의 이름을 모두 돌려준다', () => {
    expect(sameNames('휴대폰')).toEqual(['연락처', '휴대폰', '휴대전화', '전화번호'])
    expect(sameNames(' E-Mail ')).toEqual(['이메일', 'e-mail', 'email', '메일'])
  })

  it('묶음에 없는 이름이면 공백을 떼고 소문자로 바꾼 그 이름만 돌려준다', () => {
    expect(sameNames('GitHub 주소')).toEqual(['github주소'])
  })
})
