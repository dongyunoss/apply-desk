// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { buildAutofillEntries } from '../domain/autofillBookmarklet.ts'
import { EXTENSION_VERSION, extensionFiles } from './extensionFiles.ts'

const file = (name: string, appUrl = 'https://dongyunoss.github.io/apply-desk/') => {
  const found = extensionFiles(appUrl).find((entry) => entry.name === name)
  if (found === undefined) throw new Error(`${name} 파일이 없습니다`)
  return found.text
}

describe('extensionFiles: 확장 프로그램이 동작하는 범위', () => {
  it('파일 네 개를 만든다', () => {
    expect(extensionFiles('https://dongyunoss.github.io/apply-desk/').map((entry) => entry.name)).toEqual([
      'manifest.json',
      'background.js',
      'bridge.js',
      'fill.js',
    ])
  })

  it('이 앱 화면과 세 채용 사이트에서만 동작하고, 권한은 스크립트 실행 하나만 받는다', () => {
    const manifest = JSON.parse(file('manifest.json'))
    expect(manifest.manifest_version).toBe(3)
    expect(manifest.version).toBe(EXTENSION_VERSION)
    expect(manifest.permissions).toEqual(['scripting'])
    expect(manifest.host_permissions).toEqual([
      'https://dongyunoss.github.io/apply-desk/*',
      'https://*.saramin.co.kr/*',
      'https://*.jobkorea.co.kr/*',
      'https://*.linkareer.com/*',
    ])
    expect(manifest.content_scripts).toEqual([
      { matches: ['https://dongyunoss.github.io/apply-desk/*'], js: ['bridge.js'], run_at: 'document_start' },
    ])
    expect(manifest.background).toEqual({ service_worker: 'background.js' })
  })

  it('앱 주소의 포트는 빼고 적는다', () => {
    const manifest = JSON.parse(file('manifest.json', 'http://localhost:4180/apply-desk/'))
    expect(manifest.content_scripts[0].matches).toEqual(['http://localhost/apply-desk/*'])
  })
})

describe('extensionFiles: 화면과 주고받는 말', () => {
  it('화면이 쓰는 말과 확장 프로그램이 쓰는 말이 같다', () => {
    const bridge = file('bridge.js')
    expect(bridge).toContain("message.applyDesk !== 'fill-request'")
    expect(bridge).toContain("applyDesk: 'fill-result'")
    expect(bridge).toContain('dataset.applyDeskExtension')
    expect(bridge).toContain("kind: 'fill'")
    expect(file('background.js')).toContain("message.kind !== 'fill'")
    expect(file('background.js')).toContain('self.applyDeskFill')
  })

  it('화면 자신이 보낸 요청만 받는다', () => {
    expect(file('bridge.js')).toContain('event.source !== window || event.origin !== location.origin')
  })
})

describe('fill.js: 채용 사이트 페이지 안에서 도는 코드', () => {
  const entries = buildAutofillEntries([
    { id: 'name', label: '성명', type: 'short', value: '김가상' },
    { id: 'email', label: '이메일', type: 'short', value: 'gasang@example.com' },
  ])

  /** fill.js를 실행해 applyDeskFill을 꺼낸다. inFrame이면 프레임 안에서 도는 것처럼 꾸민다. */
  const load = (inFrame: boolean) => {
    const self: { applyDeskFill?: (list: typeof entries) => string[] | null } = {}
    const fakeWindow = inFrame ? { top: {} } : undefined
    new Function('self', 'window', file('fill.js'))(self, fakeWindow ?? window)
    if (self.applyDeskFill === undefined) throw new Error('applyDeskFill이 없습니다')
    return self.applyDeskFill
  }
  const value = (id: string) => (document.getElementById(id) as HTMLInputElement).value
  const form = '<label for="n">이름</label><input id="n"><label for="e">이메일</label><input id="e"><label for="x">추천인</label><input id="x">'

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('프레임 안에서는 이름이 맞는 빈 칸을 채우고 채운 항목을 돌려준다', () => {
    document.body.innerHTML = form
    expect(load(true)(entries)).toEqual(['성명', '이메일'])
    expect([value('n'), value('e'), value('x')]).toEqual(['김가상', 'gasang@example.com', ''])
  })

  it('맨 위 페이지(apply-desk 화면)는 건드리지 않는다', () => {
    document.body.innerHTML = form
    expect(load(false)(entries)).toBeNull()
    expect([value('n'), value('e')]).toEqual(['', ''])
  })

  it('채울 칸이 없는 프레임에는 알림을 띄우지 않는다', () => {
    document.body.innerHTML = '<label for="x">추천인</label><input id="x">'
    expect(load(true)(entries)).toEqual([])
    expect(document.querySelector('[role=status]')).toBeNull()
  })
})
