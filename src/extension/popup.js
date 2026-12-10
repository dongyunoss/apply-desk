// apply-desk 자동입력 확장 프로그램의 아이콘을 눌렀을 때 뜨는 창.
//
// 열리자마자 지금 보고 있는 탭의 지원서 칸을 채워 달라고 배경 스크립트(background.js)에 청하고, 결과를 보여 준다.
// apply-desk 화면을 열어 두지 않아도 되고, 어느 사이트의 페이지든 된다. 아이콘을 누른 그 탭에만 닿는다(activeTab).
// 채우는 내용은 apply-desk 화면이 이 확장 프로그램 안에 넣어 둔 내 정보의 사본이다. 이 창은 그것을 보여 주기만 하고
// 어디로도 보내지 않는다.
//
// apply-desk에 Claude API 키를 넣어 두었으면 배경 스크립트가 AI 자동입력으로 채운다. Claude가 양식을 읽고 칸을 고르는 동안
// 이 창은 한 일을 한 줄씩 보여 준다. 채우는 일은 배경 스크립트가 하므로 이 창을 닫아도 끝까지 채운다.
// 이 창은 Claude API 키를 읽지 않는다.
//
// Claude 앱처럼 채우기(Claude가 내 정보의 내용과 참고 파일을 읽고 칸에 들어갈 글을 직접 쓰는 방식)를 켜고 끄는 표시가 있다.
// 처음에는 켜져 있다. 켜져 있으면 내 정보의 내용과 참고 파일의 글이 Claude로 가고, 끄면 항목 이름만 간다.
;(() => {
  const $ = (id) => document.getElementById(id)
  /** apply-desk 앱의 주소. manifest.json의 homepage_url에 적혀 있다. */
  const APP_URL = chrome.runtime.getManifest().homepage_url
  /** 허용한 뒤 배경 스크립트가 채웠다는 소식을 기다리는 시간. 지나면 이 창이 직접 채워 달라고 한다. */
  const RESULT_WAIT_MS = 3000
  /** 보여 주는 진행 상황의 줄 수 한도 */
  const MAX_LINES = 60

  const HOW_PLAIN =
    '이름이 내 정보 항목과 같은 빈 칸만 채웁니다. 이미 내용이 있는 칸은 건드리지 않고 제출도 하지 않습니다. ' +
    'apply-desk에 Claude API 키를 넣어 두면 AI가 양식을 읽고, 이름이 다른 칸과 골라 넣는 칸까지 채웁니다.'
  const HOW_AI =
    'AI 자동입력이 켜져 있습니다. Claude가 이 페이지의 양식을 읽고 알맞은 칸을 골라 채웁니다. ' +
    'Claude에게는 양식의 생김새와 내 정보의 항목 이름만 가고, 내용은 가지 않습니다. ' +
    '이미 내용이 있는 칸은 건드리지 않고 제출도 하지 않습니다. AI가 채울 때마다 내 Claude API 사용료가 듭니다.'

  const HOW_SMART = (count) =>
    'Claude 앱처럼 채우기가 켜져 있습니다. Claude가 내 정보의 내용과 ' +
    (count > 0 ? `참고 파일 ${count}개(apply-desk의 양식 파일에 올려 둔 것)를` : '(참고 파일은 없습니다. apply-desk의 양식 파일에 전에 쓴 지원서나 이력서를 올려 두면 같이 읽습니다)') +
    ' 읽고 이 페이지의 칸에 들어갈 글을 직접 씁니다. 이때 양식의 생김새와 내 정보의 내용, 참고 파일의 글이 Claude로 갑니다. ' +
    '위의 표시를 끄면 양식의 생김새와 항목 이름만 갑니다. ' +
    '이미 내용이 있는 칸은 건드리지 않고 제출도 하지 않습니다. AI가 채울 때마다 내 Claude API 사용료가 듭니다. Claude가 쓴 글은 틀릴 수 있으니 꼭 읽어 보세요.'

  /** Claude 앱처럼 채우기가 켜져 있는지. 끈 적이 없으면 켜진 것이다. */
  let smart = true
  /** 넣어 둔 참고 파일의 개수 */
  let references = 0
  /** 채울 탭 */
  let tabId = null
  /** 페이지 안에 들어 있는 다른 사이트들("https://사이트"). 허용해야 그 안의 칸을 채울 수 있다. */
  let frames = []
  let waiting = 0
  /** 지금 보여 주고 있는 진행 상황의 줄 수 */
  let lines = 0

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

  /** AI 자동입력이 켜져 있는지에 따라 단추와 안내를 바꾼다. */
  const showMode = (aiOn) => {
    $('fill').textContent = aiOn ? 'AI로 다시 채우기' : '이 페이지 다시 채우기'
    $('plain').hidden = !aiOn
    $('smart-row').hidden = !aiOn
    $('how').textContent = !aiOn ? HOW_PLAIN : smart ? HOW_SMART(references) : HOW_AI
  }

  /** 진행 상황을 비운다. */
  const clearLog = () => {
    $('log').textContent = ''
    $('log').hidden = true
    lines = 0
  }

  /** 진행 상황 한 줄을 더한다. */
  const addLine = (line) => {
    const log = $('log')
    const item = document.createElement('li')
    item.textContent = line
    log.append(item)
    lines += 1
    if (lines > MAX_LINES) {
      log.firstChild.remove()
      lines -= 1
    }
    log.hidden = false
    log.scrollTop = log.scrollHeight
  }

  /** 저장된 내 정보가 없을 때. 채우지 않고, apply-desk에서 적어 오라고 알려 준다. */
  const showEmpty = () => {
    say('저장된 내 정보가 없어 채울 내용이 없습니다.', 'warn')
    $('empty').hidden = false
    $('fill').hidden = true
    $('plain').hidden = true
    $('smart-row').hidden = true
    $('stop').hidden = true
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

  /** AI가 채우는 중일 때. log는 배경 스크립트가 적어 둔 지금까지의 진행 상황이다. */
  const showRunning = (log) => {
    say('AI가 이 페이지의 양식을 읽고 채우는 중입니다. 이 창을 닫아도 끝까지 채웁니다.', 'busy')
    showMode(true)
    // 답보다 먼저 온 소식이 있으면 그대로 둔다.
    if (log.length > lines) {
      clearLog()
      for (const line of log) addLine(line)
    }
    $('summary').hidden = true
    $('frames').hidden = true
    $('fill').hidden = true
    $('plain').hidden = true
    $('stop').hidden = false
    $('stop').disabled = false
  }

  /** 채운 결과를 보여 준다. */
  const render = (answer) => {
    clearTimeout(waiting)
    frames = []
    $('frames').hidden = true
    if (answer && answer.ok === true && answer.running === true) {
      showRunning(strings(answer.log))
      return
    }
    $('stop').hidden = true
    $('summary').hidden = true
    $('fill').hidden = false
    $('fill').disabled = false
    $('plain').disabled = false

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
    const ai = answer.ai && typeof answer.ai === 'object' ? answer.ai : null
    showMode(ai !== null || answer.aiOn === true)
    if (ai !== null) {
      // AI 자동입력의 결과. text는 배경 스크립트가 만들어 준 문장이다.
      const text = typeof ai.text === 'string' ? ai.text : ''
      if (ai.state === 'failed') {
        const plain = strings(ai.plain)
        say(
          plain.length > 0
            ? `${text} 대신 이름이 같은 칸에 ${plain.join(', ')} 항목을 채웠습니다.`
            : `${text} 이름이 같은 빈 칸도 찾지 못했습니다.`,
          'warn',
        )
      } else {
        say(text, ai.state === 'done' && filled.length > 0 ? 'done' : 'warn')
      }
      if (typeof ai.summary === 'string' && ai.summary !== '') {
        $('summary').textContent = ai.summary
        $('summary').hidden = false
      }
    } else {
      clearLog()
      if (filled.length > 0) {
        say(`${filled.join(', ')} 항목을 채웠습니다. 내용을 확인한 뒤 직접 제출하세요.`, 'done')
      } else if (answer.app === true && answer.pages === 0) {
        say('여기는 apply-desk 화면입니다. 지원서가 열린 탭에서 눌러 주세요.', 'warn')
      } else if (answer.seen === true) {
        // 창을 열 때마다 API 사용료가 들지 않게, AI는 한 번 본 칸 때문에 다시 부르지 않는다.
        say(
          '비어 있는 칸은 AI가 이미 본 칸뿐이라 Claude를 다시 부르지 않았습니다. 다시 보게 하려면 아래의 AI로 다시 채우기를 누르세요.',
          'warn',
        )
      } else {
        say(
          '이름이 맞는 빈 칸을 찾지 못했습니다. 지원서를 쓰는 화면에서 다시 눌러 주세요. 이미 내용이 있는 칸은 채우지 않습니다.',
          'warn',
        )
      }
    }

    frames = strings(answer.frames)
    if (frames.length > 0) {
      const names = frames.map((site) => site.replace(/^https:\/\//, '')).join(', ')
      $('frames-text').textContent =
        `이 페이지 안에 다른 사이트(${names})에서 불러온 화면이 있습니다. 그 안의 칸까지 채우려면 한 번 허용해 주세요.`
      $('frames').hidden = false
    }
  }

  /**
   * 지금 보고 있는 탭을 채워 달라고 한다. mode는 open(이 창이 열리면서), again(다시 채우기를 눌러서),
   * plain(AI 없이 이름이 같은 칸만) 가운데 하나다.
   */
  const fill = (mode) => {
    say('채우는 중입니다…', 'busy')
    $('fill').disabled = true
    $('plain').disabled = true
    if (mode !== 'open') clearLog()
    return chrome.runtime
      .sendMessage({ kind: 'popup-fill', tabId, mode })
      .then(render, (error) => render({ ok: false, error: reason(error) }))
  }

  // 켜고 끈 것은 이 확장 프로그램 안에만 적어 둔다. 다음에 AI로 채울 때부터 따른다.
  $('smart').addEventListener('change', () => {
    smart = $('smart').checked
    void chrome.storage.local.set({ smart }).catch(() => {})
    $('how').textContent = smart ? HOW_SMART(references) : HOW_AI
  })

  $('fill').addEventListener('click', () => void fill('again'))
  $('plain').addEventListener('click', () => void fill('plain'))
  $('edit').addEventListener('click', openApp)
  $('open-app').addEventListener('click', openApp)

  $('stop').addEventListener('click', () => {
    $('stop').disabled = true
    say('중단하는 중입니다…', 'busy')
    void tell({ kind: 'popup-stop', tabId })
  })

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
            waiting = setTimeout(() => void fill('open'), RESULT_WAIT_MS)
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

  // 배경 스크립트가 보내는 소식. 이 창이 보고 있는 탭의 것만 듣는다.
  // popup-progress는 AI 자동입력이 한 일 한 줄, popup-result는 채우기가 끝난 결과다.
  chrome.runtime.onMessage.addListener((message) => {
    if (!message || tabId === null || message.tabId !== tabId) return
    if (message.kind === 'popup-progress' && typeof message.line === 'string') addLine(message.line)
    if (message.kind === 'popup-result') render(message.answer)
  })

  const start = async () => {
    const stored = await chrome.storage.local.get(['profile', 'smart', 'references'])
    smart = stored.smart !== false
    references = stored.references && Array.isArray(stored.references.references) ? stored.references.references.length : 0
    $('smart').checked = smart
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
    await fill('open')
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
