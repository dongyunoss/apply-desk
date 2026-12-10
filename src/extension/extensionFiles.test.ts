// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { buildAutofillEntries } from '../domain/autofillBookmarklet.ts'
import type { PageAnswer, PageCommand } from '../domain/pageAgent.ts'
import {
  AGENT_EXTENSION_VERSION,
  AUTO_EXTENSION_VERSION,
  EXTENSION_VERSION,
  extensionFiles,
  SITES_EXTENSION_VERSION,
  versionAtLeast,
} from './extensionFiles.ts'

const file = (name: string, appUrl = 'https://dongyunoss.github.io/apply-desk/') => {
  const found = extensionFiles(appUrl).find((entry) => entry.name === name)
  if (found === undefined) throw new Error(`${name} 파일이 없습니다`)
  return found.text
}

describe('extensionFiles: 확장 프로그램이 동작하는 범위', () => {
  it('파일 여섯 개를 만든다', () => {
    expect(extensionFiles('https://dongyunoss.github.io/apply-desk/').map((entry) => entry.name)).toEqual([
      'manifest.json',
      'background.js',
      'bridge.js',
      'watch.js',
      'fill.js',
      'agent.js',
    ])
  })

  it('설치하면 이 앱 화면과 세 채용 사이트에서만 동작하고, 권한은 스크립트 실행 하나만 받는다', () => {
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
    args?: unknown[]
    files?: string[]
    injectImmediately?: boolean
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
    tabs: Array<{ id: number; url: string; discarded?: boolean; frames?: Array<{ frameId: number; host: string }> }>,
    granted: string[] = [],
    answer = true,
  ) => {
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
      tabs: {
        query: async ({ url }: { url: string[] }) =>
          tabs.filter((tab) => url.some((pattern) => matches(tab.url, pattern))),
        sendMessage: async (tabId: number, message: unknown, options: unknown) => void sent.push({ tabId, message, options }),
      },
      scripting: {
        executeScript: async (injection: Injection) => {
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
    /** 뒤따라 하는 일(등록 맞추기, 알림)이 끝나기를 기다린다. */
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
    return { ask, injections, sent, requested, registered, revoke, settle }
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

  it('채용 사이트 페이지의 양식이 바뀌면 열려 있는 apply-desk 화면에 그 사실만 전한다', async () => {
    const { ask, sent, injections } = start(openTabs)
    await ask({ kind: 'page-changed' }, { tab: { id: 2 }, frameId: 4, url: 'https://www.jobkorea.co.kr/Recruit/Apply' })
    await Promise.resolve()
    expect(sent).toEqual([{ tabId: 1, message: { kind: 'page-changed' }, options: { frameId: 0 } }])
    expect(injections).toEqual([])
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

  it('누르지 않아도 채우기는 1.2.0부터 된다', () => {
    expect(versionAtLeast('1.1.0', AUTO_EXTENSION_VERSION)).toBe(false)
    expect(versionAtLeast(EXTENSION_VERSION, AUTO_EXTENSION_VERSION)).toBe(true)
  })
})
