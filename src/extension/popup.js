// apply-desk 자동입력 확장 프로그램의 아이콘을 눌렀을 때 뜨는 창.
//
// 열리자마자 지금 보고 있는 탭의 지원서 칸을 채워 달라고 배경 스크립트(background.js)에 청하고, 결과를 보여 준다.
// apply-desk 화면을 열어 두지 않아도 되고, 어느 사이트의 페이지든 된다. 아이콘을 누른 그 탭에만 닿는다(activeTab).
// 채우는 내용은 apply-desk 화면이 이 확장 프로그램 안에 넣어 둔 내 정보의 사본이다. 이 창은 그것을 보여 주기만 하고
// 어디로도 보내지 않는다.
;(() => {
  const $ = (id) => document.getElementById(id)
  /** apply-desk 앱의 주소. manifest.json의 homepage_url에 적혀 있다. */
  const APP_URL = chrome.runtime.getManifest().homepage_url
  /** 허용한 뒤 배경 스크립트가 채웠다는 소식을 기다리는 시간. 지나면 이 창이 직접 채워 달라고 한다. */
  const RESULT_WAIT_MS = 3000

  /** 채울 탭 */
  let tabId = null
  /** 페이지 안에 들어 있는 다른 사이트들("https://사이트"). 허용해야 그 안의 칸을 채울 수 있다. */
  let frames = []
  let waiting = 0

  const say = (text, tone) => {
    $('status').textContent = text
    $('status').dataset.tone = tone
  }
  const reason = (error) => String((error && error.message) || error)
  const strings = (list) => (Array.isArray(list) ? list.filter((text) => typeof text === 'string') : [])
  /** 배경 스크립트에 말을 건다. 답을 기다리지 않는 말에 쓴다. */
  const tell = (message) => chrome.runtime.sendMessage(message).catch(() => {})

  const openApp = () => {
    chrome.tabs.create({ url: `${APP_URL}#/profile` })
    window.close()
  }

  /** 저장된 내 정보가 없을 때. 채우지 않고, apply-desk에서 적어 오라고 알려 준다. */
  const showEmpty = () => {
    say('저장된 내 정보가 없어 채울 내용이 없습니다.', 'warn')
    $('empty').hidden = false
    $('fill').hidden = true
    $('frames').hidden = true
    $('profile').hidden = true
  }

  const showProfile = (entries) => {
    const items = $('items')
    items.textContent = ''
    for (const entry of entries) {
      const row = document.createElement('div')
      const label = document.createElement('dt')
      const value = document.createElement('dd')
      label.textContent = entry.label
      value.textContent = entry.value
      value.title = entry.value
      row.append(label, value)
      items.append(row)
    }
    $('profile').hidden = false
  }

  /** 채운 결과를 보여 준다. */
  const render = (answer) => {
    clearTimeout(waiting)
    frames = []
    $('frames').hidden = true
    $('fill').hidden = false
    $('fill').disabled = false

    if (!answer || answer.ok !== true) {
      const error = answer && typeof answer.error === 'string' ? answer.error : 'no-answer'
      if (error === 'no-profile') {
        showEmpty()
        return
      }
      say(
        error === 'no-access'
          ? '이 페이지는 브라우저가 확장 프로그램을 막아 둔 곳이라 채울 수 없습니다. 지원서가 열린 탭에서 다시 눌러 주세요.'
          : `채우지 못했습니다 (${error}). 페이지를 새로고침한 뒤 다시 눌러 주세요.`,
        'warn',
      )
      return
    }

    const filled = strings(answer.filled)
    if (filled.length > 0) {
      say(`${filled.join(', ')} 항목을 채웠습니다. 내용을 확인한 뒤 직접 제출하세요.`, 'done')
    } else if (answer.app === true && answer.pages === 0) {
      say('여기는 apply-desk 화면입니다. 지원서가 열린 탭에서 눌러 주세요.', 'warn')
    } else {
      say(
        '이름이 맞는 빈 칸을 찾지 못했습니다. 지원서를 쓰는 화면에서 다시 눌러 주세요. 이미 내용이 있는 칸은 채우지 않습니다.',
        'warn',
      )
    }

    frames = strings(answer.frames)
    if (frames.length > 0) {
      const names = frames.map((site) => site.replace(/^https:\/\//, '')).join(', ')
      $('frames-text').textContent =
        `이 페이지 안에 다른 사이트(${names})에서 불러온 화면이 있습니다. 그 안의 칸까지 채우려면 한 번 허용해 주세요.`
      $('frames').hidden = false
    }
  }

  /** 지금 보고 있는 탭을 채워 달라고 한다. */
  const fill = () => {
    say('채우는 중입니다…', 'busy')
    $('fill').disabled = true
    return chrome.runtime
      .sendMessage({ kind: 'popup-fill', tabId })
      .then(render, (error) => render({ ok: false, error: reason(error) }))
  }

  $('fill').addEventListener('click', () => void fill())
  $('edit').addEventListener('click', openApp)
  $('open-app').addEventListener('click', openApp)

  $('allow-frames').addEventListener('click', () => {
    const origins = frames.map((site) => `${site}/*`)
    // 브라우저의 허용 창이 뜨면 이 창이 닫힐 수 있다. 그래서 허용된 뒤에 채우는 일은 배경 스크립트가 맡고,
    // 이 창은 아직 열려 있으면 그 결과만 듣는다.
    void tell({ kind: 'popup-pending', tabId })
    say('브라우저가 허용할지 묻습니다. 허용하면 바로 채웁니다.', 'busy')
    $('allow-frames').disabled = true
    chrome.permissions
      .request({ origins })
      .then(
        (granted) => {
          if (granted) {
            // 배경 스크립트의 소식이 오지 않으면(이미 허용되어 있던 사이트면 오지 않는다) 직접 채워 달라고 한다.
            waiting = setTimeout(() => void fill(), RESULT_WAIT_MS)
          } else {
            void tell({ kind: 'popup-pending', tabId: null })
            say('허용하지 않았습니다. 다시 누르면 브라우저가 다시 묻습니다.', 'warn')
          }
        },
        (error) => {
          void tell({ kind: 'popup-pending', tabId: null })
          say(`허용을 청하지 못했습니다 (${reason(error)}).`, 'warn')
        },
      )
      .finally(() => {
        $('allow-frames').disabled = false
      })
  })

  // 허용한 뒤 배경 스크립트가 채우고 보내는 결과
  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.kind === 'popup-result') render(message.answer)
  })

  const start = async () => {
    const stored = await chrome.storage.local.get('profile')
    const entries = stored.profile && Array.isArray(stored.profile.entries) ? stored.profile.entries : []
    if (entries.length === 0) {
      showEmpty()
      return
    }
    showProfile(entries)

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (!tab || typeof tab.id !== 'number') {
      say('채울 탭을 찾지 못했습니다. 지원서가 열린 탭에서 다시 눌러 주세요.', 'warn')
      return
    }
    tabId = tab.id
    await fill()
  }

  start().catch((error) => say(`문제가 생겼습니다 (${reason(error)}).`, 'warn'))

  // 이 창을 여는 단축키가 정해져 있으면 알려 준다.
  if (chrome.commands) {
    chrome.commands.getAll().then(
      (commands) => {
        const shortcut = (commands.find((command) => command.name === '_execute_action') || {}).shortcut
        if (shortcut) $('shortcut').textContent = `단축키: ${shortcut}`
      },
      () => {},
    )
  }
})()
