// apply-desk 자동입력 확장 프로그램의 배경 스크립트.
//
// 채우는 길은 둘이다.
//
// 1. 아이콘을 눌러 채우기: 지원서가 열린 탭에서 사용자가 이 확장 프로그램의 아이콘(또는 단축키)을 누르면,
//    그 탭의 빈 칸 가운데 이름이 내 정보 항목과 같은 칸을 채운다. 어느 사이트든 되고, apply-desk 화면을 열어 두지 않아도 된다.
//    브라우저는 아이콘을 누른 그 탭에만, 그 탭이 다른 사이트로 넘어가기 전까지만 닿게 해 준다(activeTab).
//    채울 내용은 apply-desk 화면이 열릴 때마다 이 확장 프로그램 안에 넣어 두는 내 정보의 사본이다(chrome.storage.local).
//    사본은 이 브라우저 안에만 있고 어디로도 보내지 않는다. 확장 프로그램을 지우면 같이 지워진다.
//
// 2. 지원하기 화면에서 채우기: apply-desk의 지원하기 화면이 요청하면, 채용 사이트 페이지에서
//    빈 칸을 채우는 함수나 양식을 읽고 만지는 함수를 실행하고, 페이지(프레임)마다 한 일을 돌려준다.
//    채용 사이트 페이지는 지원하기 화면 안에 열린 것과, 이 브라우저의 다른 탭이나 창에 열려 있는 것을 모두 본다.
//    이 길로 닿는 사이트는 사람인, 잡코리아, 링커리어와, 사용자가 하나씩 허용해 준 사이트뿐이다.
//    다른 사이트는 브라우저가 사용자에게 직접 묻고(chrome.permissions.request), 사용자가 허용한 사이트에만 닿는다.
//    허용은 브라우저의 확장 프로그램 설정에서 언제든 거둘 수 있다.
//
// 채용 사이트 페이지에 적는 칸이 새로 보이면(watch.js가 알린다) 열려 있는 지원하기 화면에 그 사실만 전한다.

// fill.js는 이름이 같은 빈 칸을 채우는 함수(self.applyDeskFill)를,
// agent.js는 양식을 읽고 만지는 함수(self.applyDeskAgent)를 정의한다. 둘 다 apply-desk 앱의 코드에서 만든 파일이다.
importScripts('fill.js', 'agent.js')

const manifest = chrome.runtime.getManifest()
/** apply-desk 화면의 주소 규칙. bridge.js가 붙는 곳이다. */
const APP = manifest.content_scripts[0].matches
/** 처음부터 닿는 채용 사이트(사람인, 잡코리아, 링커리어)의 주소 규칙 */
const SITES = manifest.host_permissions.filter((pattern) => !APP.includes(pattern))
const APP_PREFIXES = APP.map((pattern) => pattern.replace(/\*$/, ''))
/** apply-desk 화면이 있는 사이트. 이 사이트는 채용 사이트로 허용하지 않는다. */
const APP_HOSTS = APP_PREFIXES.map((prefix) => new URL(prefix).hostname)

/** 사용자가 허용해 준 사이트의 주소 규칙은 "https://사이트/*" 꼴이다. */
const MORE_SITE = /^https:\/\/([^/*:]+)\/\*$/
/** 허용해 준 사이트에 watch.js를 붙이는 등록의 이름 */
const WATCH_ID = 'apply-desk-watch-more'

/** 주소 규칙에서 사이트 이름을 읽는다. 허용해 준 사이트의 규칙이 아니면 null. */
const moreSiteHost = (pattern) => {
  const match = MORE_SITE.exec(pattern)
  return match !== null && !APP_HOSTS.includes(match[1]) ? match[1] : null
}

/** 사용자가 허용해 준 사이트들의 주소 규칙 */
const moreSites = () =>
  chrome.permissions.getAll().then(
    (granted) => (granted.origins || []).filter((pattern) => moreSiteHost(pattern) !== null),
    () => [],
  )

/**
 * 화면이 보낸 사이트 주소("https://사이트")를 허용을 청할 주소 규칙으로 바꾼다. 받을 수 없는 주소면 null.
 * https 사이트만 받고, apply-desk 화면이 있는 사이트는 받지 않는다.
 */
const sitePattern = (origin) => {
  if (typeof origin !== 'string' || origin.length > 300) return null
  try {
    const url = new URL(origin)
    if (url.protocol !== 'https:' || url.origin !== origin) return null
    if (!url.hostname.includes('.') || APP_HOSTS.includes(url.hostname)) return null
    const pattern = `https://${url.hostname}/*`
    return MORE_SITE.test(pattern) ? pattern : null
  } catch {
    return null
  }
}

/** 아이콘을 눌렀을 때 뜨는 창의 주소 */
const POPUP_URL = chrome.runtime.getURL('popup.html')
/** 내 정보의 사본을 넣어 두는 자리(chrome.storage.local)의 이름 */
const PROFILE_KEY = 'profile'
/** 허용받은 뒤 이어서 채울 탭을 적어 두는 자리(chrome.storage.session)의 이름 */
const PENDING_KEY = 'pending'
/** 허용을 청한 뒤 이 시간이 지나면 이어서 채우지 않는다. */
const PENDING_MS = 120000
/** 페이지 안에 든 다른 사이트 가운데 허용을 청할 것으로 알려 주는 개수의 한도 */
const MAX_FRAME_SITES = 3

// 내 정보의 사본은 이 확장 프로그램의 배경 스크립트와 아이콘 창만 읽는다. 웹 페이지에 붙는 스크립트(bridge.js, watch.js)는 읽지 못하게 한다.
if (chrome.storage.local.setAccessLevel) {
  chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => {})
}

const MAX_ENTRIES = 100
/** 넣어 둘 내 정보 항목 하나의 이름과 내용의 길이 한도 */
const MAX_LABEL = 200
const MAX_VALUE = 50000
const MAX_NOTE = 300
const MAX_STEPS = 100
const STEP_KINDS = ['fill', 'click', 'pick']

const isEntry = (entry) =>
  entry !== null &&
  typeof entry === 'object' &&
  typeof entry.label === 'string' &&
  typeof entry.value === 'string' &&
  Array.isArray(entry.names) &&
  entry.names.every((name) => typeof name === 'string')

/** 사본으로 넣어 둘 수 있는 항목인지 본다. 지나치게 긴 것은 받지 않는다. */
const isStoredEntry = (entry) =>
  isEntry(entry) &&
  entry.label.length <= MAX_LABEL &&
  entry.value.length <= MAX_VALUE &&
  entry.names.length <= MAX_ENTRIES &&
  entry.names.every((name) => name.length <= MAX_LABEL)

const isStrings = (list) => Array.isArray(list) && list.length <= MAX_ENTRIES && list.every((text) => typeof text === 'string')

const isStep = (step) =>
  step !== null &&
  typeof step === 'object' &&
  STEP_KINDS.includes(step.do) &&
  typeof step.id === 'string' &&
  (step.do === 'click' || (typeof step.item === 'string' && typeof step.part === 'string'))

/** AI 자동입력이 보낸 명령이 정해 둔 모양인지 본다. */
const isCommand = (command) => {
  if (command === null || typeof command !== 'object') return false
  if (command.kind === 'look') return isStrings(command.secrets)
  if (command.kind === 'tell') return typeof command.text === 'string' && command.text.length <= MAX_NOTE
  if (command.kind !== 'act') return false
  const { steps, values } = command
  return (
    Array.isArray(steps) &&
    steps.length <= MAX_STEPS &&
    steps.every(isStep) &&
    values !== null &&
    typeof values === 'object' &&
    isStrings(Object.values(values))
  )
}

/**
 * 탭 하나의 모든 프레임에서 함수를 실행하고, 채용 사이트 페이지가 돌려준 것만 모은다.
 * withTop이 거짓이면 탭의 맨 위 페이지(apply-desk 화면)는 아무 일도 하지 않고 null을 돌려준다.
 */
const runInTab = (tabId, func, args, withTop) =>
  chrome.scripting
    .executeScript({
      // 권한을 받은 사이트(사람인, 잡코리아, 링커리어)의 프레임에서만 실행된다.
      target: { tabId, allFrames: true },
      func,
      args: [...args, withTop],
      // 다른 탭의 페이지가 다 열리기를 기다리느라 답이 늦어지지 않게, 지금 열려 있는 만큼에서 바로 실행한다.
      injectImmediately: withTop,
    })
    .then((results) => results.filter((result) => result.result).map((result) => result.result))

/** 다른 탭이나 창에 열려 있는 채용 사이트 페이지들. 허용해 준 사이트의 페이지도 같이 본다. */
const siteTabs = async (appTabId) =>
  chrome.tabs.query({ url: [...SITES, ...(await moreSites())] }).then(
    (tabs) => tabs.filter((tab) => typeof tab.id === 'number' && tab.id !== appTabId && !tab.discarded),
    () => [],
  )

/** 지원하기 화면 안에 열린 채용 사이트 페이지와, 다른 탭이나 창의 채용 사이트 페이지에서 함수를 실행한다. */
const runOnSites = async (appTabId, func, args) => {
  const others = await siteTabs(appTabId)
  const groups = await Promise.all([
    runInTab(appTabId, func, args, false),
    // 닫히는 중이거나 아직 열리지 않은 탭은 건너뛴다.
    ...others.map((tab) => runInTab(tab.id, func, args, true).catch(() => [])),
  ])
  return groups.flat()
}

/** 주소가 apply-desk 화면의 것인지 본다. */
const isAppUrl = (address) => {
  if (typeof address !== 'string') return false
  try {
    const { protocol, hostname, pathname } = new URL(address)
    return APP_PREFIXES.some((prefix) => `${protocol}//${hostname}${pathname}`.startsWith(prefix))
  } catch {
    return false
  }
}

/** 보낸 곳이 apply-desk 화면(탭의 맨 위 페이지)인지 본다. */
const fromApp = (sender) => sender.frameId === 0 && isAppUrl(sender.url)

/** 보낸 곳이 이 확장 프로그램의 아이콘을 눌러 뜬 창인지 본다. 탭에 열린 페이지가 아니다. */
const fromPopup = (sender) => !sender.tab && typeof sender.url === 'string' && sender.url.split(/[?#]/)[0] === POPUP_URL

const failure = (error) => ({ ok: false, error: String((error && error.message) || error) })

/** 넣어 둔 내 정보의 사본. 없으면 빈 목록. */
const storedEntries = async () => {
  const stored = await chrome.storage.local.get(PROFILE_KEY)
  const profile = stored[PROFILE_KEY]
  return profile && Array.isArray(profile.entries) ? profile.entries.filter(isEntry) : []
}

/**
 * 페이지 안에서 실행해, 이 페이지에 들어 있는 다른 사이트의 화면(프레임)들을 알아낸다.
 * 광고나 방문 기록용의 작은 프레임은 빼고, 지원서가 들어갈 만한 크기의 것만 센다. 페이지의 내용은 읽지 않는다.
 */
const frameSites = () => {
  const sites = []
  for (const frame of document.querySelectorAll('iframe')) {
    const box = frame.getBoundingClientRect()
    if (box.width < 240 || box.height < 120) continue
    try {
      const { protocol, origin } = new URL(frame.src, location.href)
      if (protocol === 'https:' && origin !== location.origin && !sites.includes(origin)) sites.push(origin)
    } catch {
      // 주소를 읽을 수 없는 프레임은 건너뛴다.
    }
  }
  return { site: location.origin, frames: sites }
}

/** 탭에 들어 있지만 이 확장 프로그램이 닿지 못한 다른 사이트들("https://사이트"). 허용하면 그 안의 칸도 채울 수 있다. */
const unreachedSites = async (tabId) => {
  const results = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: frameSites })
  const looked = results.map((result) => result.result).filter((found) => found && Array.isArray(found.frames))
  const reached = looked.map((found) => found.site)
  const sites = [...new Set(looked.flatMap((found) => found.frames))].filter((site) => !reached.includes(site))
  const unreached = []
  for (const site of sites) {
    if (unreached.length >= MAX_FRAME_SITES) break
    const pattern = sitePattern(site)
    if (pattern !== null && !(await chrome.permissions.contains({ origins: [pattern] }))) unreached.push(site)
  }
  return unreached
}

/**
 * 아이콘을 눌러 채우기. 넣어 둔 내 정보로 그 탭의 빈 칸 가운데 이름이 같은 칸을 채우고,
 * 채운 항목의 이름(filled), 닿은 페이지 수(pages), 닿지 못한 다른 사이트(frames)를 돌려준다.
 * 사용자가 아이콘을 누른 탭이 아니면 브라우저가 막으므로 no-access로 끝난다.
 */
const popupFill = async (tabId) => {
  const entries = await storedEntries()
  if (entries.length === 0) return { ok: false, error: 'no-profile' }
  try {
    const tab = await chrome.tabs.get(tabId)
    // apply-desk 화면에서 누르면 화면 자체는 두고, 그 안에 열린 채용 사이트 페이지만 채운다.
    const app = isAppUrl(tab.url)
    const pages = (await runInTab(tabId, self.applyDeskFill, [entries], !app)).filter(Array.isArray)
    const frames = await unreachedSites(tabId).catch(() => [])
    return { ok: true, filled: [...new Set(pages.flat())], pages: pages.length, frames, app }
  } catch {
    return { ok: false, error: 'no-access' }
  }
}

/**
 * 아이콘 창에서 페이지 안의 다른 사이트를 허용하면, 적어 둔 탭을 이어서 채우고 그 결과를 아이콘 창에 알린다.
 * 브라우저의 허용 창이 뜨면서 아이콘 창이 닫혔을 수 있다. 그때는 듣는 곳이 없어도 채우기는 한다.
 */
const fillPending = async () => {
  const stored = await chrome.storage.session.get(PENDING_KEY)
  const pending = stored[PENDING_KEY]
  if (!pending) return
  await chrome.storage.session.remove(PENDING_KEY)
  if (typeof pending.tabId !== 'number' || Date.now() - pending.at > PENDING_MS) return
  const answer = await popupFill(pending.tabId)
  chrome.runtime.sendMessage({ kind: 'popup-result', answer }).catch(() => {})
}

/** 열려 있는 apply-desk 화면들에 알림을 전한다. 알림에는 이름만 있고 내용은 없다. */
const tellApp = (kind) =>
  chrome.tabs.query({ url: APP }).then(
    (tabs) => {
      for (const tab of tabs) {
        if (typeof tab.id !== 'number') continue
        chrome.tabs.sendMessage(tab.id, { kind }, { frameId: 0 }).catch(() => {})
      }
    },
    () => {},
  )

let syncing = Promise.resolve()
/**
 * 허용해 준 사이트의 페이지에도 watch.js가 붙도록 등록을 맞춘다. 허용이 늘거나 줄 때마다 부른다.
 * 사람인, 잡코리아, 링커리어에는 manifest.json에 적은 대로 처음부터 붙는다.
 */
const syncWatch = () => {
  const sync = async () => {
    const matches = await moreSites()
    const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [WATCH_ID] })
    if (matches.length === 0) {
      if (registered.length > 0) await chrome.scripting.unregisterContentScripts({ ids: [WATCH_ID] })
    } else if (registered.length > 0) {
      await chrome.scripting.updateContentScripts([{ id: WATCH_ID, matches }])
    } else {
      await chrome.scripting.registerContentScripts([
        { id: WATCH_ID, matches, js: ['watch.js'], runAt: 'document_idle', allFrames: true, persistAcrossSessions: true },
      ])
    }
  }
  syncing = syncing.then(sync).catch(() => {})
  return syncing
}

/**
 * 방금 허용받은 사이트의 페이지가 이미 열려 있으면 거기에도 watch.js를 붙인다.
 * 등록해 둔 스크립트는 새로 열리는 페이지에만 붙기 때문이다.
 */
const watchOpenPages = async (patterns) => {
  const hosts = patterns.map(moreSiteHost).filter((host) => host !== null)
  if (hosts.length === 0) return
  const tabs = await chrome.tabs.query({ url: [...APP, ...patterns] }).catch(() => [])
  await Promise.all(
    tabs.map(async (tab) => {
      if (typeof tab.id !== 'number' || tab.discarded) return
      try {
        // 그 사이트의 프레임만 고른다. apply-desk 화면이나 다른 채용 사이트의 프레임에는 다시 붙이지 않는다.
        const frames = await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          func: (names) => location.protocol === 'https:' && names.includes(location.hostname),
          args: [hosts],
        })
        const frameIds = frames.filter((frame) => frame.result === true).map((frame) => frame.frameId)
        if (frameIds.length > 0) {
          await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds }, files: ['watch.js'] })
        }
      } catch {
        // 닫히는 중이거나 닿을 수 없는 탭은 건너뛴다.
      }
    }),
  )
}

chrome.runtime.onInstalled.addListener(() => void syncWatch())
chrome.runtime.onStartup.addListener(() => void syncWatch())
chrome.permissions.onAdded.addListener((added) => {
  void syncWatch()
    .then(() => watchOpenPages(added.origins || []))
    .then(() => tellApp('access-changed'))
  void fillPending().catch(() => {})
})
chrome.permissions.onRemoved.addListener(() => {
  void syncWatch().then(() => tellApp('access-changed'))
})

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || !message) return

  // 아이콘을 눌러 뜬 창이 보낸 요청. 사용자가 아이콘을 누른 탭을 넣어 둔 내 정보로 채운다.
  if (fromPopup(sender)) {
    if (message.kind === 'popup-fill') {
      if (typeof message.tabId !== 'number') {
        respond({ ok: false, error: 'bad-request' })
        return
      }
      popupFill(message.tabId).then(respond, (error) => respond(failure(error)))
      return true
    }
    // 페이지 안의 다른 사이트를 허용받으면 이어서 채울 탭을 적어 둔다. tabId가 null이면 지운다.
    if (message.kind === 'popup-pending') {
      const done =
        typeof message.tabId === 'number'
          ? chrome.storage.session.set({ [PENDING_KEY]: { tabId: message.tabId, at: Date.now() } })
          : chrome.storage.session.remove(PENDING_KEY)
      done.then(
        () => respond({ ok: true }),
        (error) => respond(failure(error)),
      )
      return true
    }
    return
  }

  if (!sender.tab) return

  // watch.js가 채용 사이트 페이지에서 보낸 알림. 열려 있는 apply-desk 화면에 "양식이 바뀌었다"는 것만 전한다.
  if (message.kind === 'page-changed') {
    void tellApp('page-changed')
    return
  }

  // 아래는 이 확장 프로그램의 bridge.js가 apply-desk 화면(탭의 맨 위 페이지)에서 보낸 요청만 받는다.
  if (!fromApp(sender)) return

  // 이 사이트에 닿아도 된다고 허용받았는지 알려 준다.
  if (message.kind === 'site') {
    const pattern = sitePattern(message.origin)
    if (pattern === null) {
      respond({ ok: false, error: 'bad-request' })
      return
    }
    chrome.permissions.contains({ origins: [pattern] }).then(
      (allowed) => respond({ ok: true, allowed }),
      (error) => respond(failure(error)),
    )
    return true
  }

  // 이 사이트에 닿아도 되는지 브라우저가 사용자에게 묻게 한다. 사용자가 화면에서 누른 직후에만 물을 수 있고,
  // 사용자가 허용해야만 닿는다. 이미 허용한 사이트면 묻지 않고 허용으로 답한다.
  if (message.kind === 'allow-site') {
    const pattern = sitePattern(message.origin)
    if (pattern === null) {
      respond({ ok: false, error: 'bad-request' })
      return
    }
    chrome.permissions.request({ origins: [pattern] }).then(
      (allowed) => respond({ ok: true, allowed }),
      (error) => respond(failure(error)),
    )
    return true
  }

  // 화면이 열릴 때와 내 정보를 고칠 때마다 보내는 내 정보의 사본. 아이콘을 눌러 채울 때 쓰려고 넣어 둔다.
  // 내용이 있는 항목이 하나도 없으면 넣어 둔 것을 지운다.
  if (message.kind === 'profile') {
    const entries = message.entries
    if (!Array.isArray(entries) || entries.length > MAX_ENTRIES || !entries.every(isStoredEntry)) {
      respond({ ok: false, error: 'bad-request' })
      return
    }
    const done =
      entries.length === 0
        ? chrome.storage.local.remove(PROFILE_KEY)
        : chrome.storage.local.set({
            [PROFILE_KEY]: {
              entries: entries.map(({ label, names, value }) => ({ label, names, value })),
              savedAt: Date.now(),
            },
          })
    done.then(
      () => respond({ ok: true, saved: entries.length }),
      (error) => respond(failure(error)),
    )
    return true
  }

  if (message.kind === 'fill') {
    const entries = message.entries
    if (!Array.isArray(entries) || entries.length > MAX_ENTRIES || !entries.every(isEntry)) {
      respond({ ok: false, error: 'bad-request' })
      return
    }
    runOnSites(sender.tab.id, self.applyDeskFill, [entries]).then(
      (pages) => respond({ ok: true, pages: pages.filter(Array.isArray) }),
      (error) => respond(failure(error)),
    )
    // 답을 나중에 보낸다는 표시
    return true
  }

  if (message.kind === 'agent') {
    if (!isCommand(message.command)) {
      respond({ ok: false, error: 'bad-request' })
      return
    }
    runOnSites(sender.tab.id, self.applyDeskAgent, [message.command]).then(
      (frames) => respond({ ok: true, frames }),
      (error) => respond(failure(error)),
    )
    return true
  }
})
