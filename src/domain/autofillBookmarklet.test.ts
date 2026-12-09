import { describe, expect, it } from 'vitest'
import { buildAutofillBookmarklet, buildAutofillEntries } from './autofillBookmarklet.ts'
import type { ProfileItem } from './profile.ts'

const profile: ProfileItem[] = [
  { id: 'name', label: ' 성명 ', type: 'short', value: '김가상' },
  { id: 'phone', label: '연락처', type: 'short', value: '   ' },
  { id: 'x', label: '', type: 'short', value: '이름 없는 항목' },
  { id: 'a', label: '지원 동기', type: 'long', value: '따옴표 " 와 </script> 와\n줄바꿈' },
]

describe('buildAutofillEntries', () => {
  it('이름과 내용이 모두 있는 항목만 담는다', () => {
    expect(buildAutofillEntries(profile).map((entry) => entry.label)).toEqual(['성명', '지원 동기'])
  })

  it('비슷한 말로 적힌 칸도 찾도록 같은 항목으로 보는 이름을 모두 담는다', () => {
    expect(buildAutofillEntries(profile)).toEqual([
      { label: '성명', names: ['성명', '이름'], value: '김가상' },
      { label: '지원 동기', names: ['지원동기'], value: '따옴표 " 와 </script> 와\n줄바꿈' },
    ])
  })
})

describe('buildAutofillBookmarklet', () => {
  it('javascript: 주소 하나에 채우는 코드와 내 정보를 담는다', () => {
    const href = buildAutofillBookmarklet(profile)
    const script = decodeURIComponent(href.slice('javascript:'.length))

    expect(href).toMatch(/^javascript:[A-Za-z0-9%\-_.!~*'()]+$/)
    expect(script).toContain(JSON.stringify(buildAutofillEntries(profile)))
    expect(script).not.toContain('이름 없는 항목')
  })

  it('어디로도 보내지 않는다', () => {
    const script = decodeURIComponent(buildAutofillBookmarklet(profile).slice('javascript:'.length))

    expect(script).not.toMatch(/fetch|XMLHttpRequest|sendBeacon|WebSocket|\.src\b|https?:/)
  })
})
