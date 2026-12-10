// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { buildAutofillEntries } from '../domain/autofillBookmarklet.ts'
import type { PageAnswer, PageCommand } from '../domain/pageAgent.ts'
import { AGENT_EXTENSION_VERSION, EXTENSION_VERSION, extensionFiles, versionAtLeast } from './extensionFiles.ts'

const file = (name: string, appUrl = 'https://dongyunoss.github.io/apply-desk/') => {
  const found = extensionFiles(appUrl).find((entry) => entry.name === name)
  if (found === undefined) throw new Error(`${name} 파일이 없습니다`)
  return found.text
}

describe('extensionFiles: 확장 프로그램이 동작하는 범위', () => {
  it('파일 다섯 개를 만든다', () => {
    expect(extensionFiles('https://dongyunoss.github.io/apply-desk/').map((entry) => entry.name)).toEqual([
      'manifest.json',
      'background.js',
      'bridge.js',
      'fill.js',
      'agent.js',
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
    expect(bridge).toContain("'fill-request': { result: 'fill-result'")
    expect(bridge).toContain("'agent-request': { result: 'agent-result'")
    expect(bridge).toContain('dataset.applyDeskExtension')
    expect(bridge).toContain("kind: 'fill', entries: message.entries")
    expect(bridge).toContain("kind: 'agent', command: message.command")
    const background = file('background.js')
    expect(background).toContain("message.kind === 'fill'")
    expect(background).toContain('self.applyDeskFill')
    expect(background).toContain("message.kind === 'agent'")
    expect(background).toContain('self.applyDeskAgent')
    expect(background).toContain("importScripts('fill.js', 'agent.js')")
  })

  it('확장 프로그램은 탭의 맨 위 페이지에 붙은 자기 스크립트가 보낸 요청만 받는다', () => {
    expect(file('background.js')).toContain('sender.id !== chrome.runtime.id || !sender.tab || sender.frameId !== 0')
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

describe('agent.js: AI 자동입력이 채용 사이트 페이지 안에서 돌리는 코드', () => {
  /** agent.js를 실행해 applyDeskAgent를 꺼낸다. inFrame이면 프레임 안에서 도는 것처럼 꾸민다. */
  const load = (inFrame: boolean) => {
    const self: { applyDeskAgent?: (command: PageCommand) => Promise<PageAnswer> | null } = {}
    new Function('self', 'window', file('agent.js'))(self, inFrame ? { top: {} } : window)
    if (self.applyDeskAgent === undefined) throw new Error('applyDeskAgent가 없습니다')
    return self.applyDeskAgent
  }

  afterEach(() => {
    document.body.innerHTML = ''
    delete (globalThis as { __applyDeskAgent?: unknown }).__applyDeskAgent
  })

  it('프레임 안에서는 양식을 읽고, 시킨 칸을 채운다', async () => {
    document.body.innerHTML = '<label for="n">지원자명</label><input id="n">'
    const agent = load(true)

    const looked = await agent({ kind: 'look', secrets: ['김가상'] })
    if (looked?.kind !== 'look') throw new Error('양식을 읽지 못했습니다')
    expect(looked.page.fields).toMatchObject([{ kind: 'text', label: '지원자명', filled: false }])

    const acted = await agent({
      kind: 'act',
      steps: [{ do: 'fill', id: looked.page.fields[0].id, item: '성명', part: 'whole' }],
      values: { 성명: '김가상' },
      settleMs: 0,
    })
    expect(acted).toEqual({ kind: 'act', results: [{ index: 0, result: { ok: true } }] })
    expect((document.getElementById('n') as HTMLInputElement).value).toBe('김가상')
  })

  it('맨 위 페이지(apply-desk 화면)는 읽지도 만지지도 않는다', () => {
    document.body.innerHTML = '<label for="n">지원자명</label><input id="n">'
    expect(load(false)({ kind: 'look', secrets: [] })).toBeNull()
  })
})

describe('versionAtLeast', () => {
  it('설치된 확장 프로그램이 AI 자동입력을 할 수 있는 버전인지 가린다', () => {
    expect(versionAtLeast('1.0.0', AGENT_EXTENSION_VERSION)).toBe(false)
    expect(versionAtLeast(EXTENSION_VERSION, AGENT_EXTENSION_VERSION)).toBe(true)
    expect(versionAtLeast('1.10.0', '1.9.3')).toBe(true)
    expect(versionAtLeast('2.0', '1.9.3')).toBe(true)
    expect(versionAtLeast('1.1', '1.1.0')).toBe(true)
    expect(versionAtLeast('', '1.1.0')).toBe(false)
  })
})
