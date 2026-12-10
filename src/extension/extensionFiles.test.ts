// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildAutofillEntries } from '../domain/autofillBookmarklet.ts'
import type { PageAnswer, PageCommand } from '../domain/pageAgent.ts'
import {
  AGENT_EXTENSION_VERSION,
  AUTO_EXTENSION_VERSION,
  EXTENSION_SHORTCUT,
  EXTENSION_VERSION,
  extensionFiles,
  POPUP_EXTENSION_VERSION,
  SITES_EXTENSION_VERSION,
  versionAtLeast,
} from './extensionFiles.ts'

const file = (name: string, appUrl = 'https://dongyunoss.github.io/apply-desk/') => {
  const found = extensionFiles(appUrl).find((entry) => entry.name === name)
  if (found === undefined || !('text' in found)) throw new Error(`${name} 파일이 없습니다`)
  return found.text
}

describe('extensionFiles: 확장 프로그램이 동작하는 범위', () => {
  it('파일 아홉 개를 만든다', () => {
    expect(extensionFiles('https://dongyunoss.github.io/apply-desk/').map((entry) => entry.name)).toEqual([
      'manifest.json',
      'background.js',
      'bridge.js',
      'watch.js',
      'popup.html',
      'popup.js',
      'fill.js',
      'agent.js',
      'icon.png',
    ])
  })

  it('아이콘은 PNG 그림이다', () => {
    const icon = extensionFiles('https://dongyunoss.github.io/apply-desk/').find((entry) => entry.name === 'icon.png')
    if (icon === undefined || !('bytes' in icon)) throw new Error('icon.png가 없습니다')
    expect([...icon.bytes.slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    // 너비와 높이는 128
    expect([...icon.bytes.slice(16, 24)]).toEqual([0, 0, 0, 128, 0, 0, 0, 128])
  })

  it('설치하면 이 앱 화면과 세 채용 사이트에서만 동작한다. 권한은 스크립트 실행, 누른 탭에 닿기, 사본 넣어 두기만 받는다', () => {
    const manifest = JSON.parse(file('manifest.json'))
    expect(manifest.manifest_version).toBe(3)
    expect(manifest.version).toBe(EXTENSION_VERSION)
    expect(manifest.permissions).toEqual(['scripting', 'activeTab', 'storage'])
    expect(manifest.host_permissions).toEqual([
      'https://dongyunoss.github.io/apply-desk/*',
      'https://*.saramin.co.kr/*',
      'https://*.jobkorea.co.kr/*',
      'https://*.linkareer.com/*',
    ])
    expect(manifest.content_scripts).toEqual([
      { matches: ['https://dongyunoss.github.io/apply-desk/*'], js: ['bridge.js'], run_at: 'document_start' },
      {
        matches: ['https://*.saramin.co.kr/*', 'https://*.jobkorea.co.kr/*', 'https://*.linkareer.com/*'],
        js: ['watch.js'],
        run_at: 'document_idle',
        all_frames: true,
      },
    ])
    expect(manifest.background).toEqual({ service_worker: 'background.js' })
  })

  it('다른 사이트는 처음부터 닿지 않고, 사용자가 허용할 수 있는 것으로만 적어 둔다 (https만)', () => {
    const manifest = JSON.parse(file('manifest.json'))
    expect(manifest.optional_host_permissions).toEqual(['https://*/*'])
    expect(manifest.host_permissions.some((pattern: string) => pattern.includes('://*/'))).toBe(false)
    expect(JSON.stringify(manifest)).not.toContain('<all_urls>')
  })

  it('앱 주소의 포트는 빼고 적는다', () => {
    const manifest = JSON.parse(file('manifest.json', 'http://localhost:4180/apply-desk/'))
    expect(manifest.content_scripts[0].matches).toEqual(['http://localhost/apply-desk/*'])
  })

  it('아이콘이나 단축키를 누르면 창이 뜨고, 그 창이 apply-desk를 열 주소를 안다', () => {
    const manifest = JSON.parse(file('manifest.json', 'http://localhost:4180/apply-desk/'))
    expect(manifest.action).toEqual({
      default_title: 'apply-desk 자동입력: 이 페이지의 지원서 칸 채우기',
      default_icon: { 128: 'icon.png' },
      default_popup: 'popup.html',
    })
    expect(manifest.icons).toEqual({ 128: 'icon.png' })
    expect(manifest.commands).toEqual({
      _execute_action: { suggested_key: { default: EXTENSION_SHORTCUT, mac: 'MacCtrl+Shift+F' } },
    })
    // 포트까지 적힌 앱 주소
    expect(manifest.homepage_url).toBe('http://localhost:4180/apply-desk/')
  })

  it('브라우저가 받는 길이(132자) 안에서 설명을 적는다', () => {
    const { description } = JSON.parse(file('manifest.json'))
    expect(description.length).toBeLessThanOrEqual(132)
    expect(description).toContain('아이콘을 누르면')
  })

  it('아이콘 창은 바깥의 스크립트를 부르지 않고 popup.js 하나만 쓴다', () => {
    const page = file('popup.html')
    expect(page.match(/<script[^>]*>/g)).toEqual(['<script src="popup.js">'])
    expect(page).not.toMatch(/https?:\/\//)
    // 내 정보를 바깥으로 보낼 길을 쓰지 않는다.
    expect(file('popup.js')).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource/)
    expect(file('background.js')).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource/)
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

  it('양식이 바뀌었다는 알림도 같은 말을 쓴다', () => {
    expect(file('watch.js')).toContain("chrome.runtime.sendMessage({ kind: 'page-changed' }")
    expect(file('background.js')).toContain("message.kind === 'page-changed'")
    expect(file('bridge.js')).toContain("const NOTICES = ['page-changed', 'access-changed']")
    expect(file('bridge.js')).toContain('window.postMessage({ applyDesk: message.kind }, location.origin)')
  })

  it('다른 사이트를 허용받았는지 묻고 허용을 청하는 말도 같다', () => {
    const bridge = file('bridge.js')
    expect(bridge).toContain("'site-request': { result: 'site-result'")
    expect(bridge).toContain("'allow-request': { result: 'allow-result'")
    expect(bridge).toContain("kind: 'site', origin: message.origin")
    expect(bridge).toContain("kind: 'allow-site', origin: message.origin")
    const background = file('background.js')
    expect(background).toContain("message.kind === 'site'")
    expect(background).toContain("message.kind === 'allow-site'")
    expect(background).toContain("tellApp('access-changed')")
  })

  it('내 정보의 사본을 넣어 두는 말과, 아이콘 창이 쓰는 말도 같다', () => {
    const bridge = file('bridge.js')
    expect(bridge).toContain("'profile-request': { result: 'profile-result'")
    expect(bridge).toContain("kind: 'profile', entries: message.entries")
    const background = file('background.js')
    expect(background).toContain("message.kind === 'profile'")
    expect(background).toContain("message.kind === 'popup-fill'")
    expect(background).toContain("message.kind === 'popup-pending'")
    expect(background).toContain("kind: 'popup-result', answer")
    const popup = file('popup.js')
    expect(popup).toContain("kind: 'popup-fill', tabId")
    expect(popup).toContain("kind: 'popup-pending', tabId")
    expect(popup).toContain("message.kind === 'popup-result'")
    expect(popup).toContain("chrome.storage.local.get('profile')")
    expect(background).toContain("const PROFILE_KEY = 'profile'")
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
    const self: { applyDeskFill?: (list: typeof entries, withTop?: boolean) => string[] | null } = {}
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

  it('다른 탭에 열린 채용 사이트 페이지는 맨 위 페이지도 채운다', () => {
    document.body.innerHTML = form
    expect(load(false)(entries, true)).toEqual(['성명', '이메일'])
    expect(value('n')).toBe('김가상')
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
    const self: { applyDeskAgent?: (command: PageCommand, withTop?: boolean) => Promise<PageAnswer> | null } = {}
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

  it('다른 탭에 열린 채용 사이트 페이지는 맨 위 페이지도 읽는다', async () => {
    document.body.innerHTML = '<label for="n">지원자명</label><input id="n">'
    const looked = await load(false)({ kind: 'look', secrets: [] }, true)
    expect(looked).toMatchObject({ kind: 'look', page: { fields: [{ label: '지원자명' }] } })
  })
})

describe('background.js: 요청을 받아 채용 사이트 페이지로 보내는 코드', () => {
  const APP_URL = 'https://dongyunoss.github.io/apply-desk/'
  type Listener = (message: unknown, sender: object, respond: (answer: unknown) => void) => unknown
  interface Injection {
    target: { tabId: number; allFrames?: boolean; frameIds?: number[] }
    func?: { name: string }
    args?: unknown[]
    files?: string[]
    injectImmediately?: boolean
  }
  /** 탭 안의 페이지(프레임) 하나가 자기 안에 든 다른 사이트의 화면을 알려 주는 답 */
  interface Around {
    site: string
    frames: string[]
  }
  interface Registered {
    id: string
    matches: string[]
    js?: string[]
    runAt?: string
    allFrames?: boolean
    persistAcrossSessions?: boolean
  }
  type PermissionListener = (change: { origins?: string[] }) => void

  /**
   * background.js를 가짜 chrome으로 실행한다. tabs는 열려 있는 탭들이고, granted는 사용자가 이미 허용해 준 사이트의 주소 규칙이다.
   * answer는 브라우저의 허용 창에서 사용자가 고를 답이다.
   */
  const start = (
    tabs: Array<{
      id: number
      url: string
      discarded?: boolean
      frames?: Array<{ frameId: number; host: string }>
      /** 확장 프로그램이 닿은 페이지들이 알려 주는, 자기 안에 든 다른 사이트의 화면 */
      around?: Around[]
      /** 브라우저가 확장 프로그램을 막아 둔 탭(설정 화면, 아이콘을 누르지 않은 탭) */
      locked?: boolean
    }>,
    granted: string[] = [],
    answer = true,
  ) => {
    const local: Record<string, unknown> = {}
    const session: Record<string, unknown> = {}
    const area = (store: Record<string, unknown>) => ({
      get: async (key: string) => (key in store ? { [key]: store[key] } : {}),
      set: async (items: Record<string, unknown>) => void Object.assign(store, structuredClone(items)),
      remove: async (key: string) => void delete store[key],
    })
    const told: unknown[] = []
    let accessLevel: unknown
    const injections: Injection[] = []
    const sent: Array<{ tabId: number; message: unknown; options: unknown }> = []
    const requested: string[][] = []
    const registered: Registered[] = []
    const origins = [...granted]
    const added: PermissionListener[] = []
    const removed: PermissionListener[] = []
    let listener: Listener | undefined
    // 브라우저의 주소 규칙처럼, "*.사이트"는 그 사이트 자체와 그 아래의 모든 주소에 맞는다.
    const matches = (url: string, pattern: string) =>
      new RegExp(
        `^${pattern
          .replace(/[.+?^${}()|[\]\\/]/g, '\\$&')
          .replace('\\/\\/*\\.', '\\/\\/(.*\\.)?')
          .replace(/\*/g, '.*')}$`,
      ).test(url)
    const chrome = {
      runtime: {
        id: 'ext',
        getManifest: () => JSON.parse(file('manifest.json', APP_URL)),
        getURL: (path: string) => `chrome-extension://ext/${path}`,
        // 아이콘 창이 닫혀 있으면 듣는 곳이 없어 실패한다.
        sendMessage: async (message: unknown) => {
          told.push(message)
          throw new Error('Receiving end does not exist.')
        },
        onMessage: { addListener: (heard: Listener) => (listener = heard) },
        onInstalled: { addListener: () => {} },
        onStartup: { addListener: () => {} },
      },
      permissions: {
        // 브라우저는 앱 화면의 사이트를 경로 없이 돌려준다.
        getAll: async () => ({
          origins: ['https://dongyunoss.github.io/*', 'https://*.saramin.co.kr/*', 'https://*.jobkorea.co.kr/*', 'https://*.linkareer.com/*', ...origins],
        }),
        contains: async ({ origins: asked }: { origins: string[] }) => asked.every((pattern) => origins.includes(pattern)),
        request: async ({ origins: asked }: { origins: string[] }) => {
          requested.push(asked)
          if (!answer) return false
          const fresh = asked.filter((pattern) => !origins.includes(pattern))
          origins.push(...fresh)
          if (fresh.length > 0) for (const tell of added) tell({ origins: fresh })
          return true
        },
        onAdded: { addListener: (heard: PermissionListener) => void added.push(heard) },
        onRemoved: { addListener: (heard: PermissionListener) => void removed.push(heard) },
      },
      storage: {
        local: {
          ...area(local),
          setAccessLevel: async (level: unknown) => void (accessLevel = level),
        },
        session: area(session),
      },
      tabs: {
        get: async (tabId: number) => {
          const found = tabs.find((tab) => tab.id === tabId)
          if (found === undefined) throw new Error(`No tab with id: ${tabId}.`)
          // 닿을 수 없는 탭은 주소를 알려 주지 않는다.
          return found.locked ? { id: found.id } : { id: found.id, url: found.url }
        },
        query: async ({ url }: { url: string[] }) =>
          tabs.filter((tab) => url.some((pattern) => matches(tab.url, pattern))),
        sendMessage: async (tabId: number, message: unknown, options: unknown) => void sent.push({ tabId, message, options }),
      },
      scripting: {
        executeScript: async (injection: Injection) => {
          const target = tabs.find((tab) => tab.id === injection.target.tabId)
          if (target?.locked) throw new Error('Cannot access contents of the page.')
          // 페이지 안에 든 다른 사이트의 화면을 알아보는 코드
          if (injection.func?.name === 'frameSites') {
            return (target?.around ?? []).map((result, frameId) => ({ frameId, result }))
          }
          injections.push(injection)
          if (injection.files !== undefined) return []
          // 인자가 하나뿐인 것은 "이 프레임이 그 사이트의 것인가"를 묻는 코드다.
          if (injection.args?.length === 1) {
            const hosts = injection.args[0] as string[]
            const frames = tabs.find((tab) => tab.id === injection.target.tabId)?.frames ?? []
            return frames.map((frame) => ({ frameId: frame.frameId, result: hosts.includes(frame.host) }))
          }
          return [{ frameId: 0, result: null }, { frameId: 3, result: [`tab ${injection.target.tabId}`] }]
        },
        getRegisteredContentScripts: async ({ ids }: { ids: string[] }) => registered.filter((script) => ids.includes(script.id)),
        registerContentScripts: async (scripts: Registered[]) => void registered.push(...scripts),
        updateContentScripts: async (scripts: Array<{ id: string; matches: string[] }>) => {
          for (const script of scripts) {
            const found = registered.find((one) => one.id === script.id)
            if (found !== undefined) found.matches = script.matches
          }
        },
        unregisterContentScripts: async ({ ids }: { ids: string[] }) => {
          for (const id of ids) registered.splice(registered.findIndex((script) => script.id === id), 1)
        },
      },
    }
    const self = { applyDeskFill: () => null, applyDeskAgent: () => null }
    new Function('chrome', 'self', 'importScripts', file('background.js', APP_URL))(chrome, self, () => {})
    if (listener === undefined) throw new Error('요청을 듣는 코드가 없습니다')
    const heard = listener
    /** 요청을 보내고 답을 기다린다. 답하지 않는 요청이면 undefined로 끝난다. */
    const ask = (message: unknown, sender: object) =>
      new Promise<unknown>((resolve) => {
        if (heard(message, { id: 'ext', ...sender }, resolve) !== true) resolve(undefined)
      })
    /** 사용자가 브라우저의 설정에서 허용을 거둔 것처럼 꾸민다. */
    const revoke = (pattern: string) => {
      origins.splice(origins.indexOf(pattern), 1)
      for (const tell of removed) tell({ origins: [pattern] })
    }
    /** 사용자가 아이콘 창에서 페이지 안의 다른 사이트를 허용한 것처럼 꾸민다. */
    const grant = (pattern: string) => {
      origins.push(pattern)
      for (const tell of added) tell({ origins: [pattern] })
    }
    /** 뒤따라 하는 일(등록 맞추기, 알림)이 끝나기를 기다린다. */
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
    return { ask, injections, sent, requested, registered, revoke, grant, settle, local, session, told, accessLevel: () => accessLevel }
  }
  const app = { tab: { id: 1 }, frameId: 0, url: `${APP_URL}#/apply?url=x` }
  const look = { kind: 'agent', command: { kind: 'look', secrets: [] } }
  const openTabs = [
    { id: 1, url: `${APP_URL}#/apply?url=x` },
    { id: 2, url: 'https://www.jobkorea.co.kr/Recruit/Apply' },
    { id: 3, url: 'https://example.com/' },
    { id: 4, url: 'https://www.saramin.co.kr/zf_user/apply', discarded: true },
    { id: 5, url: 'https://linkareer.com/cover-letter' },
  ]

  it('지원하기 화면 안의 페이지와 다른 탭의 채용 사이트 페이지에서 실행한다. 다른 사이트의 탭과 잠든 탭은 뺀다', async () => {
    const { ask, injections } = start(openTabs)
    const answer = await ask(look, app)
    expect(injections.map((injection) => [injection.target.tabId, injection.args?.at(-1)])).toEqual([
      [1, false],
      [2, true],
      [5, true],
    ])
    expect(injections.every((injection) => injection.target.allFrames)).toBe(true)
    expect(answer).toEqual({ ok: true, frames: [['tab 1'], ['tab 2'], ['tab 5']] })
  })

  it('채용 사이트 페이지나 다른 프레임이 보낸 요청은 받지 않는다', async () => {
    const { ask, injections } = start(openTabs)
    expect(await ask(look, { tab: { id: 2 }, frameId: 0, url: 'https://www.jobkorea.co.kr/Recruit/Apply' })).toBeUndefined()
    expect(await ask(look, { ...app, frameId: 7 })).toBeUndefined()
    expect(await ask(look, { ...app, url: 'https://dongyunoss.github.io/other-app/' })).toBeUndefined()
    expect(await ask(look, { ...app, id: 'another-extension' })).toBeUndefined()
    expect(injections).toEqual([])
  })

  it('정해 둔 모양이 아닌 명령은 실행하지 않는다', async () => {
    const { ask, injections } = start(openTabs)
    expect(await ask({ kind: 'agent', command: { kind: 'look' } }, app)).toEqual({ ok: false, error: 'bad-request' })
    expect(await ask({ kind: 'agent', command: { kind: 'tell', text: 3 } }, app)).toEqual({ ok: false, error: 'bad-request' })
    expect(await ask({ kind: 'agent', command: { kind: 'run', code: 'alert(1)' } }, app)).toEqual({ ok: false, error: 'bad-request' })
    expect(injections).toEqual([])
    expect(await ask({ kind: 'agent', command: { kind: 'tell', text: '채웠습니다' } }, app)).toMatchObject({ ok: true })
  })

  describe('사용자가 허용해 준 다른 사이트', () => {
    const SITE = 'https://careers.gasang.co.kr'
    const PATTERN = 'https://careers.gasang.co.kr/*'
    const moreTabs = [
      { id: 1, url: `${APP_URL}#/apply?url=x`, frames: [{ frameId: 0, host: 'dongyunoss.github.io' }, { frameId: 8, host: 'careers.gasang.co.kr' }, { frameId: 9, host: 'www.saramin.co.kr' }] },
      { id: 2, url: 'https://www.jobkorea.co.kr/Recruit/Apply' },
      { id: 6, url: 'https://careers.gasang.co.kr/apply/12', frames: [{ frameId: 0, host: 'careers.gasang.co.kr' }] },
      { id: 7, url: 'https://shop.gasang.co.kr/' },
    ]

    it('허용받지 않은 사이트의 탭에서는 실행하지 않는다', async () => {
      const { ask, injections } = start(moreTabs)
      await ask(look, app)
      expect(injections.map((injection) => injection.target.tabId)).toEqual([1, 2])
    })

    it('허용받은 사이트의 탭에서는 실행한다. 이름이 비슷한 다른 사이트의 탭은 뺀다', async () => {
      const { ask, injections } = start(moreTabs, [PATTERN])
      await ask(look, app)
      expect(injections.map((injection) => [injection.target.tabId, injection.args?.at(-1)])).toEqual([
        [1, false],
        [2, true],
        [6, true],
      ])
    })

    it('허용받았는지 물으면 알려 준다', async () => {
      expect(await start(moreTabs).ask({ kind: 'site', origin: SITE }, app)).toEqual({ ok: true, allowed: false })
      expect(await start(moreTabs, [PATTERN]).ask({ kind: 'site', origin: SITE }, app)).toEqual({ ok: true, allowed: true })
    })

    it('허용을 청하면 그 사이트 하나만 브라우저에 묻고, 사용자의 답을 돌려준다', async () => {
      const yes = start(moreTabs)
      expect(await yes.ask({ kind: 'allow-site', origin: SITE }, app)).toEqual({ ok: true, allowed: true })
      expect(yes.requested).toEqual([[PATTERN]])

      const no = start(moreTabs, [], false)
      expect(await no.ask({ kind: 'allow-site', origin: SITE }, app)).toEqual({ ok: true, allowed: false })
      await no.settle()
      expect(no.registered).toEqual([])
    })

    it.each([
      'http://careers.gasang.co.kr',
      'https://careers.gasang.co.kr/apply',
      'https://*.gasang.co.kr',
      'https://*',
      'https://dongyunoss.github.io',
      'https://intranet',
      '<all_urls>',
      '*://*/*',
      'chrome://extensions',
      '',
      42,
      null,
    ])('받을 수 없는 사이트 주소로는 묻지 않는다: %s', async (origin) => {
      const { ask, requested } = start(moreTabs)
      expect(await ask({ kind: 'allow-site', origin }, app)).toEqual({ ok: false, error: 'bad-request' })
      expect(await ask({ kind: 'site', origin }, app)).toEqual({ ok: false, error: 'bad-request' })
      expect(requested).toEqual([])
    })

    it('apply-desk 화면이 아닌 곳에서 온 청은 듣지 않는다', async () => {
      const { ask, requested } = start(moreTabs)
      const fromSite = { tab: { id: 6 }, frameId: 0, url: 'https://careers.gasang.co.kr/apply/12' }
      expect(await ask({ kind: 'allow-site', origin: 'https://evil.gasang.kr' }, fromSite)).toBeUndefined()
      expect(await ask({ kind: 'allow-site', origin: SITE }, { ...app, frameId: 8 })).toBeUndefined()
      expect(requested).toEqual([])
    })

    it('허용받으면 그 사이트의 페이지에 watch.js가 붙게 등록하고, 이미 열려 있는 그 사이트의 프레임에도 붙이고, 화면에 알린다', async () => {
      const { ask, injections, registered, sent, settle } = start(moreTabs)
      await ask({ kind: 'allow-site', origin: SITE }, app)
      await settle()
      expect(registered).toEqual([
        { id: 'apply-desk-watch-more', matches: [PATTERN], js: ['watch.js'], runAt: 'document_idle', allFrames: true, persistAcrossSessions: true },
      ])
      // 앱 탭에서는 그 사이트의 프레임(8)에만, 그 사이트의 탭에서는 맨 위 프레임에 붙인다. 사람인 프레임(9)과 앱 화면(0)에는 다시 붙이지 않는다.
      expect(injections.filter((injection) => injection.files !== undefined)).toEqual([
        { target: { tabId: 1, frameIds: [8] }, files: ['watch.js'] },
        { target: { tabId: 6, frameIds: [0] }, files: ['watch.js'] },
      ])
      expect(sent).toEqual([{ tabId: 1, message: { kind: 'access-changed' }, options: { frameId: 0 } }])
    })

    it('사이트를 더 허용받으면 등록을 고치고, 허용을 다 거두면 등록을 지운다', async () => {
      const { ask, registered, revoke, sent, settle } = start(moreTabs, [PATTERN])
      await ask({ kind: 'allow-site', origin: 'https://recruit.gasang.kr' }, app)
      await settle()
      expect(registered.map((script) => script.matches)).toEqual([[PATTERN, 'https://recruit.gasang.kr/*']])
      revoke(PATTERN)
      await settle()
      expect(registered.map((script) => script.matches)).toEqual([['https://recruit.gasang.kr/*']])
      revoke('https://recruit.gasang.kr/*')
      await settle()
      expect(registered).toEqual([])
      expect(sent.map((one) => one.message)).toEqual([{ kind: 'access-changed' }, { kind: 'access-changed' }, { kind: 'access-changed' }])
    })
  })

  describe('내 정보의 사본', () => {
    const entries = buildAutofillEntries([
      { id: 'name', label: '성명', type: 'short', value: '김가상' },
      { id: 'email', label: '이메일', type: 'short', value: 'gasang@example.com' },
    ])

    it('앱 화면이 보낸 내 정보를 넣어 둔다. 적어 둔 것 말고 딸려 온 것은 버린다', async () => {
      const { ask, local } = start(openTabs)
      const sent = entries.map((entry) => ({ ...entry, extra: '딸려 온 것' }))
      expect(await ask({ kind: 'profile', entries: sent }, app)).toEqual({ ok: true, saved: 2 })
      expect(local.profile).toMatchObject({ entries })
      expect(JSON.stringify(local.profile)).not.toContain('딸려 온 것')
      expect(typeof (local.profile as { savedAt: unknown }).savedAt).toBe('number')
    })

    it('내용이 있는 항목이 없으면 넣어 둔 것을 지운다', async () => {
      const { ask, local } = start(openTabs)
      await ask({ kind: 'profile', entries }, app)
      expect(await ask({ kind: 'profile', entries: [] }, app)).toEqual({ ok: true, saved: 0 })
      expect(local).toEqual({})
    })

    it('앱 화면이 아닌 곳에서 온 것과 모양이 다른 것은 넣어 두지 않는다', async () => {
      const { ask, local } = start(openTabs)
      const fromSite = { tab: { id: 2 }, frameId: 0, url: 'https://www.jobkorea.co.kr/Recruit/Apply' }
      expect(await ask({ kind: 'profile', entries }, fromSite)).toBeUndefined()
      expect(await ask({ kind: 'profile', entries }, { ...app, frameId: 7 })).toBeUndefined()
      expect(await ask({ kind: 'profile', entries: 'x' }, app)).toEqual({ ok: false, error: 'bad-request' })
      expect(await ask({ kind: 'profile', entries: [{ label: '성명', names: ['성명'], value: 3 }] }, app)).toEqual({ ok: false, error: 'bad-request' })
      expect(await ask({ kind: 'profile', entries: [{ label: '성명', names: ['성명'], value: '가'.repeat(50001) }] }, app)).toEqual({ ok: false, error: 'bad-request' })
      expect(local).toEqual({})
    })

    it('사본은 웹 페이지에 붙는 스크립트가 읽지 못하게 해 둔다', () => {
      expect(start(openTabs).accessLevel()).toEqual({ accessLevel: 'TRUSTED_CONTEXTS' })
    })
  })

  describe('아이콘을 눌러 채우기', () => {
    const entries = buildAutofillEntries([{ id: 'name', label: '성명', type: 'short', value: '김가상' }])
    const popup = { url: 'chrome-extension://ext/popup.html' }
    const SITE = 'https://company.gasang.kr'
    const INNER = 'https://apply.gasang-form.kr'
    const siteTabs = [
      { id: 1, url: `${APP_URL}#/profile` },
      { id: 3, url: `${SITE}/careers/apply` },
      { id: 8, url: 'chrome://extensions/', locked: true },
      // 지원서가 다른 사이트의 화면으로 들어 있는 페이지. 광고 사이트는 이미 닿아 있다.
      { id: 9, url: `${SITE}/careers/embedded`, around: [{ site: SITE, frames: [INNER, 'https://ads.gasang-ads.kr'] }, { site: 'https://ads.gasang-ads.kr', frames: [] }] },
    ]
    /** 내 정보의 사본을 넣어 둔 채로 시작한다. */
    const ready = async (granted: string[] = []) => {
      const started = start(siteTabs, granted)
      await started.ask({ kind: 'profile', entries }, app)
      return started
    }

    it('누른 탭의 맨 위 페이지까지, 넣어 둔 내 정보로 채운다. 허용받지 않은 사이트여도 된다', async () => {
      const { ask, injections, requested } = await ready()
      expect(await ask({ kind: 'popup-fill', tabId: 3 }, popup)).toEqual({ ok: true, filled: ['tab 3'], pages: 1, frames: [], app: false })
      expect(injections).toMatchObject([{ target: { tabId: 3, allFrames: true }, args: [entries, true] }])
      // 브라우저에 사이트 허용을 청하지 않는다. 아이콘을 누른 것으로 그 탭에 닿는다.
      expect(requested).toEqual([])
    })

    it('apply-desk 화면에서 누르면 화면 자체는 두고 그 안에 열린 페이지만 채운다', async () => {
      const { ask, injections } = await ready()
      expect(await ask({ kind: 'popup-fill', tabId: 1 }, popup)).toMatchObject({ ok: true, app: true })
      expect(injections).toMatchObject([{ target: { tabId: 1, allFrames: true }, args: [entries, false] }])
    })

    it('넣어 둔 내 정보가 없으면 채우지 않고 그렇다고 알려 준다', async () => {
      const { ask, injections } = start(siteTabs)
      expect(await ask({ kind: 'popup-fill', tabId: 3 }, popup)).toEqual({ ok: false, error: 'no-profile' })
      expect(injections).toEqual([])
    })

    it('브라우저가 막아 둔 탭과 없는 탭은 닿지 못했다고 알려 준다', async () => {
      const { ask } = await ready()
      expect(await ask({ kind: 'popup-fill', tabId: 8 }, popup)).toEqual({ ok: false, error: 'no-access' })
      expect(await ask({ kind: 'popup-fill', tabId: 77 }, popup)).toEqual({ ok: false, error: 'no-access' })
      expect(await ask({ kind: 'popup-fill', tabId: '3' }, popup)).toEqual({ ok: false, error: 'bad-request' })
    })

    it('아이콘 창이 아닌 곳에서 온 청은 듣지 않는다', async () => {
      const { ask, injections } = await ready()
      const fromSite = { tab: { id: 3 }, frameId: 0, url: `${SITE}/careers/apply` }
      expect(await ask({ kind: 'popup-fill', tabId: 3 }, fromSite)).toBeUndefined()
      expect(await ask({ kind: 'popup-fill', tabId: 3 }, app)).toBeUndefined()
      expect(await ask({ kind: 'popup-fill', tabId: 3 }, { url: 'chrome-extension://ext/other.html' })).toBeUndefined()
      expect(await ask({ kind: 'popup-fill', tabId: 3 }, { ...popup, id: 'another-extension' })).toBeUndefined()
      expect(injections).toEqual([])
    })

    it('페이지 안에 닿지 못한 다른 사이트의 화면이 있으면 그 사이트를 알려 준다. 이미 닿은 사이트와 허용받은 사이트는 뺀다', async () => {
      const first = await ready()
      expect(await first.ask({ kind: 'popup-fill', tabId: 9 }, popup)).toMatchObject({ ok: true, frames: [INNER] })
      const allowed = await ready([`${INNER}/*`])
      expect(await allowed.ask({ kind: 'popup-fill', tabId: 9 }, popup)).toMatchObject({ ok: true, frames: [] })
    })

    it('그 사이트를 허용하면 적어 둔 탭을 이어서 채우고, 결과를 아이콘 창에 알린다', async () => {
      const { ask, grant, injections, session, settle, told } = await ready()
      expect(await ask({ kind: 'popup-pending', tabId: 9 }, popup)).toEqual({ ok: true })
      expect(session.pending).toMatchObject({ tabId: 9 })
      grant(`${INNER}/*`)
      await settle()
      expect(injections.filter((injection) => injection.args?.length === 2)).toMatchObject([{ target: { tabId: 9 }, args: [entries, true] }])
      expect(told).toEqual([{ kind: 'popup-result', answer: { ok: true, filled: ['tab 9'], pages: 1, frames: [], app: false } }])
      expect(session).toEqual({})
    })

    it('허용하지 않아 지운 뒤나, 적어 둔 지 오래된 뒤에는 이어서 채우지 않는다', async () => {
      const denied = await ready()
      await denied.ask({ kind: 'popup-pending', tabId: 9 }, popup)
      expect(await denied.ask({ kind: 'popup-pending', tabId: null }, popup)).toEqual({ ok: true })
      denied.grant(`${INNER}/*`)
      await denied.settle()
      expect(denied.told).toEqual([])

      const late = await ready()
      await late.ask({ kind: 'popup-pending', tabId: 9 }, popup)
      ;(late.session.pending as { at: number }).at -= 121_000
      late.grant(`${INNER}/*`)
      await late.settle()
      expect(late.told).toEqual([])
      expect(late.session).toEqual({})
    })

    it('앱 화면에서 사이트를 허용했을 때는 아무 탭도 이어서 채우지 않는다', async () => {
      const { ask, settle, told } = await ready()
      await ask({ kind: 'allow-site', origin: 'https://careers.gasang.co.kr' }, app)
      await settle()
      expect(told).toEqual([])
    })
  })

  it('채용 사이트 페이지의 양식이 바뀌면 열려 있는 apply-desk 화면에 그 사실만 전한다', async () => {
    const { ask, sent, injections } = start(openTabs)
    await ask({ kind: 'page-changed' }, { tab: { id: 2 }, frameId: 4, url: 'https://www.jobkorea.co.kr/Recruit/Apply' })
    await Promise.resolve()
    expect(sent).toEqual([{ tabId: 1, message: { kind: 'page-changed' }, options: { frameId: 0 } }])
    expect(injections).toEqual([])
  })
})

describe('popup.js: 아이콘을 누르면 뜨는 창', () => {
  const APP_URL = 'https://dongyunoss.github.io/apply-desk/'
  const entries = buildAutofillEntries([
    { id: 'name', label: '성명', type: 'short', value: '김가상' },
    { id: 'email', label: '이메일', type: 'short', value: 'gasang@example.com' },
  ])
  type Heard = (message: unknown) => void

  /**
   * 아이콘 창을 가짜 chrome으로 연다. saved는 넣어 둔 내 정보, tab은 지금 보고 있는 탭,
   * answers는 채워 달라는 청에 배경 스크립트가 차례로 돌려줄 답, allow는 브라우저의 허용 창에서 고를 답이다.
   */
  const open = async (options: { saved?: typeof entries; tab?: { id: number } | null; answers?: unknown[]; allow?: boolean }) => {
    const { saved = entries, tab = { id: 5 }, answers = [], allow = true } = options
    document.body.innerHTML = file('popup.html').split('<body>')[1].split('<script')[0]
    const sent: unknown[] = []
    const opened: string[] = []
    const requested: string[][] = []
    let closed = 0
    let heard: Heard = () => {}
    const chrome = {
      runtime: {
        getManifest: () => ({ homepage_url: APP_URL }),
        sendMessage: async (message: { kind: string }) => {
          sent.push(message)
          return message.kind === 'popup-fill' ? answers.shift() : { ok: true }
        },
        onMessage: { addListener: (listener: Heard) => (heard = listener) },
      },
      storage: { local: { get: async () => (saved.length > 0 ? { profile: { entries: saved, savedAt: 1 } } : {}) } },
      tabs: {
        query: async () => (tab === null ? [] : [tab]),
        create: ({ url }: { url: string }) => void opened.push(url),
      },
      permissions: {
        request: async ({ origins }: { origins: string[] }) => {
          requested.push(origins)
          return allow
        },
      },
      commands: { getAll: async () => [{ name: '_execute_action', shortcut: 'Ctrl+Shift+F' }] },
    }
    new Function('chrome', 'window', file('popup.js'))(chrome, { close: () => void closed++ })
    await vi.waitFor(() => expect(text('status')).not.toContain('불러오는 중'))
    return { sent, opened, requested, tell: (message: unknown) => heard(message), closed: () => closed }
  }
  const element = (id: string) => document.getElementById(id) as HTMLElement
  const text = (id: string) => element(id).textContent ?? ''
  const shown = (id: string) => !element(id).hidden
  const done = { ok: true, filled: ['성명', '이메일'], pages: 1, frames: [], app: false }
  const none = { ok: true, filled: [], pages: 1, frames: [], app: false }

  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('열리자마자 지금 보고 있는 탭을 채워 달라고 하고, 채운 항목을 알려 준다', async () => {
    const { sent } = await open({ answers: [done] })
    expect(sent).toEqual([{ kind: 'popup-fill', tabId: 5 }])
    expect(text('status')).toBe('성명, 이메일 항목을 채웠습니다. 내용을 확인한 뒤 직접 제출하세요.')
    expect(element('status').dataset.tone).toBe('done')
    expect(shown('fill')).toBe(true)
    expect(shown('frames')).toBe(false)
    expect(shown('empty')).toBe(false)
  })

  it('넣어 둔 내 정보를 보여 주고, 고치기를 누르면 apply-desk의 내 정보 화면을 연다', async () => {
    const { opened, closed } = await open({ answers: [done] })
    expect(shown('profile')).toBe(true)
    expect([...document.querySelectorAll('#items dt')].map((node) => node.textContent)).toEqual(['성명', '이메일'])
    expect([...document.querySelectorAll('#items dd')].map((node) => node.textContent)).toEqual(['김가상', 'gasang@example.com'])
    element('edit').click()
    expect(opened).toEqual([`${APP_URL}#/profile`])
    expect(closed()).toBe(1)
  })

  it('내 정보의 내용은 글자로만 넣는다 (꺾쇠가 들어 있어도 화면이 깨지지 않는다)', async () => {
    const tricky = buildAutofillEntries([{ id: 'x', label: '한마디', type: 'long', value: '<img src=x onerror=alert(1)>' }])
    await open({ saved: tricky, answers: [none] })
    expect(document.querySelector('#items img')).toBeNull()
    expect(document.querySelector('#items dd')?.textContent).toBe('<img src=x onerror=alert(1)>')
  })

  it('넣어 둔 내 정보가 없으면 채워 달라고 하지 않고, apply-desk를 열라고 알려 준다', async () => {
    const { sent, opened } = await open({ saved: [] })
    expect(sent).toEqual([])
    expect(text('status')).toContain('저장된 내 정보가 없어')
    expect(shown('empty')).toBe(true)
    expect(shown('fill')).toBe(false)
    expect(shown('profile')).toBe(false)
    element('open-app').click()
    expect(opened).toEqual([`${APP_URL}#/profile`])
  })

  it('이름이 맞는 빈 칸이 없으면 그렇다고 알려 주고, 다시 채우기를 누르면 다시 청한다', async () => {
    const { sent } = await open({ answers: [none, done] })
    expect(text('status')).toContain('이름이 맞는 빈 칸을 찾지 못했습니다')
    expect(element('status').dataset.tone).toBe('warn')
    element('fill').click()
    await vi.waitFor(() => expect(text('status')).toContain('채웠습니다'))
    expect(sent).toEqual([{ kind: 'popup-fill', tabId: 5 }, { kind: 'popup-fill', tabId: 5 }])
  })

  it('브라우저가 막아 둔 페이지와 apply-desk 화면에서는 까닭을 알려 준다', async () => {
    await open({ answers: [{ ok: false, error: 'no-access' }] })
    expect(text('status')).toContain('브라우저가 확장 프로그램을 막아 둔 곳')
    await open({ answers: [{ ok: true, filled: [], pages: 0, frames: [], app: true }] })
    expect(text('status')).toContain('여기는 apply-desk 화면입니다')
    await open({ answers: [undefined] })
    expect(text('status')).toContain('채우지 못했습니다 (no-answer)')
    await open({ tab: null })
    expect(text('status')).toContain('채울 탭을 찾지 못했습니다')
  })

  describe('페이지 안에 다른 사이트의 화면이 들어 있을 때', () => {
    const inner = { ...none, frames: ['https://apply.gasang-form.kr'] }

    it('그 사이트를 알려 주고, 허용하면 배경 스크립트가 채운 결과를 보여 준다', async () => {
      const { sent, requested, tell } = await open({ answers: [inner] })
      expect(shown('frames')).toBe(true)
      expect(text('frames-text')).toContain('다른 사이트(apply.gasang-form.kr)')
      element('allow-frames').click()
      await vi.waitFor(() => expect(requested).toEqual([['https://apply.gasang-form.kr/*']]))
      // 허용 창이 뜨기 전에, 이어서 채울 탭을 배경 스크립트에 알려 둔다.
      expect(sent).toEqual([{ kind: 'popup-fill', tabId: 5 }, { kind: 'popup-pending', tabId: 5 }])
      tell({ kind: 'popup-result', answer: done })
      expect(text('status')).toContain('성명, 이메일 항목을 채웠습니다')
      expect(shown('frames')).toBe(false)
    })

    it('허용하지 않으면 이어서 채울 탭을 지우고 그렇다고 알려 준다', async () => {
      const { sent } = await open({ answers: [inner], allow: false })
      element('allow-frames').click()
      await vi.waitFor(() => expect(text('status')).toContain('허용하지 않았습니다'))
      expect(sent.at(-1)).toEqual({ kind: 'popup-pending', tabId: null })
      expect(shown('frames')).toBe(true)
    })

    it('허용했는데 배경 스크립트의 소식이 없으면 직접 채워 달라고 한다', async () => {
      const { sent } = await open({ answers: [inner, done] })
      vi.useFakeTimers()
      element('allow-frames').click()
      await vi.advanceTimersByTimeAsync(3100)
      expect(sent.filter((message) => (message as { kind: string }).kind === 'popup-fill')).toHaveLength(2)
      expect(text('status')).toContain('채웠습니다')
    })
  })

  it('정해진 단축키를 알려 준다', async () => {
    await open({ answers: [done] })
    await vi.waitFor(() => expect(text('shortcut')).toBe('단축키: Ctrl+Shift+F'))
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

  it('다른 사이트 채우기는 1.3.0부터 된다', () => {
    expect(versionAtLeast('1.2.0', SITES_EXTENSION_VERSION)).toBe(false)
    expect(versionAtLeast(EXTENSION_VERSION, SITES_EXTENSION_VERSION)).toBe(true)
  })

  it('아이콘을 눌러 채우기는 1.4.0부터 된다', () => {
    expect(versionAtLeast('1.3.0', POPUP_EXTENSION_VERSION)).toBe(false)
    expect(versionAtLeast(EXTENSION_VERSION, POPUP_EXTENSION_VERSION)).toBe(true)
  })

  it('누르지 않아도 채우기는 1.2.0부터 된다', () => {
    expect(versionAtLeast('1.1.0', AUTO_EXTENSION_VERSION)).toBe(false)
    expect(versionAtLeast(EXTENSION_VERSION, AUTO_EXTENSION_VERSION)).toBe(true)
  })
})
