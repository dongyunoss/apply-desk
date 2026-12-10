import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { buttonClass } from '../components/buttonClass.ts'
import DeadlineBadge from '../components/DeadlineBadge.tsx'
import Page, { EmptyState } from '../components/Page.tsx'
import { db, loadApiKey, loadAutoFill, loadProfile, saveAutoFill, type SavedPosting } from '../db.ts'
import { agentFailure, agentLogLine, agentNotice, pageNote } from '../domain/agentNotice.ts'
import { agentItems } from '../domain/agentPrompt.ts'
import { AI_MIN_FIELDS, freshFields, MAX_AUTO_AI_RUNS, rememberFields } from '../domain/autoFill.ts'
import { buildAutofillEntries } from '../domain/autofillBookmarklet.ts'
import { daysUntil } from '../domain/deadline.ts'
import { fillNotice } from '../domain/extensionFill.ts'
import type { ProfileItem } from '../domain/profile.ts'
import { canEmbed, otherSite, SOURCE_NAMES, sourceName } from '../domain/sources.ts'
import {
  AGENT_EXTENSION_VERSION,
  AUTO_EXTENSION_VERSION,
  EXTENSION_VERSION,
  ICON_AI_EXTENSION_VERSION,
  POPUP_EXTENSION_VERSION,
  SITES_EXTENSION_VERSION,
  versionAtLeast,
} from '../extension/extensionFiles.ts'
import {
  allowSite,
  embeddedPages,
  extensionVersion,
  fillEmbeddedPages,
  lookAtForms,
  onAccessChanged,
  onPagesChanged,
  siteAllowed,
  tellPages,
} from '../extensionBridge.ts'
import { runFormAgent } from '../formAgent.ts'
import { answersPath } from '../paths.ts'
import AgentBox from './AgentBox.tsx'
import ExtensionInstall from './ExtensionInstall.tsx'
import LinkOpen from './LinkOpen.tsx'
import ProfilePanel from './ProfilePanel.tsx'

/**
 * 안에 넣은 채용 사이트 페이지에 허락하는 일.
 * 그 사이트의 스크립트, 로그인(자기 쿠키), 양식 제출, 새 창, 알림창, 첨부 파일 내려받기는 되고,
 * 이 앱의 화면을 다른 주소로 바꾸는 것(allow-top-navigation)은 뺐다.
 */
const FRAME_ALLOWS =
  'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads'

/**
 * 확장 프로그램 없이는 채울 수 없는 이유.
 * 브라우저는 한 사이트의 페이지가 다른 사이트의 페이지를 읽거나 고치지 못하게 막는다(동일 출처 정책).
 * 그 일은 브라우저에 설치한 확장 프로그램만 할 수 있다.
 */
const NEEDS_EXTENSION =
  '채용 사이트의 칸은 브라우저가 막고 있어 이 앱만으로는 채울 수 없습니다. 아래의 자동입력 확장 프로그램을 한 번 설치하면, 그 뒤로는 지원서 칸이 보일 때마다 알아서 채워집니다. 다른 탭에 연 지원서는 확장 프로그램의 아이콘을 누르면 채워집니다.'

/**
 * 지원하기 화면. 왼쪽에 공고가 올라온 채용 사이트의 페이지를 앱 안에서 열고, 오른쪽에 저장된 인적사항을 둔다.
 *
 * 자동입력 확장 프로그램이 설치되어 있으면, 채용 사이트 페이지에 지원서 칸이 보일 때 누르지 않아도 인적사항을 채운다.
 * 이 화면 안에 열린 페이지뿐 아니라, 채용 사이트가 새 탭이나 새 창으로 연 지원서도 채운다.
 * Claude API 키까지 넣어 두면 채우는 일을 AI가 한다. Claude가 양식을 보고 어느 칸에 무엇을 넣을지 정하고,
 * 확장 프로그램이 그대로 넣는다. 키가 없으면 이름이 같은 빈 칸만 채운다.
 *
 * 저장해 둔 공고만 안에 넣는다. 다른 사이트의 주소는 사용자가 링크로 바로 열기에 직접 넣어야 저장되므로,
 * 남이 만든 이 앱의 주소만으로 아무 사이트나 이 앱 안에 띄우게 할 수는 없다.
 *
 * 사람인, 잡코리아, 링커리어가 아닌 사이트는 확장 프로그램이 처음부터 닿지 못한다. 그 사이트를 채워도 되는지
 * 브라우저가 사용자에게 묻고, 허용한 사이트만 채운다.
 *
 * 다른 사이트 안에 열리는 것을 막아 둔 사이트가 많다. 그런 사이트는 새 탭에서 열고, 그 탭에서 확장 프로그램의
 * 아이콘을 눌러 채운다(확장 프로그램 1.4.0부터). 그 길은 이 화면을 거치지 않으므로 허용을 묻지도 않는다.
 */
export default function ApplyPage() {
  const [params] = useSearchParams()
  const url = params.get('url')
  const [today] = useState(() => new Date())

  // 주소를 같이 돌려받아, 공고가 바뀐 직후 앞 공고의 페이지가 잠깐 보이지 않게 한다.
  const data = useLiveQuery(
    async () => ({
      url,
      posting: url === null ? undefined : await db.postings.get(url),
      profile: await loadProfile(),
      apiKey: (await loadApiKey()) ?? '',
      auto: await loadAutoFill(),
    }),
    [url],
  )

  if (data === undefined || data.url !== url) return null
  const { posting, profile, apiKey, auto } = data

  if (posting === undefined) {
    return (
      <Page title="지원하기" description="공고가 올라온 채용 사이트의 페이지를 이 앱 안에서 엽니다.">
        <EmptyState>
          <p>공고를 찾을 수 없습니다. 삭제한 공고이거나 주소가 잘못되었습니다.</p>
          <Link to="/" className="mt-2 inline-block font-medium text-stone-900 underline">
            공고 목록으로 돌아가기
          </Link>
        </EmptyState>
      </Page>
    )
  }

  // 공고가 바뀌면 앞 공고에서 채운 결과와 본 칸의 기록을 남기지 않도록 key를 준다.
  return <Applying key={posting.url} posting={posting} profile={profile} apiKey={apiKey} auto={auto} today={today} />
}

/** 채운 결과. log는 AI가 한 일, summary는 Claude가 마지막에 남긴 정리다. */
interface FillResult {
  done: boolean | null
  text: string | null
  log: string[]
  summary: string | null
}

interface ApplyingProps {
  posting: SavedPosting
  profile: ProfileItem[]
  /** 저장된 Claude API 키. 없으면 빈 글 */
  apiKey: string
  /** 지원서 칸이 보이면 누르지 않아도 채울지. 화면을 열 때 저장되어 있던 값이다. */
  auto: boolean
  today: Date
}

/** 공고 하나의 지원하기 화면. */
function Applying({ posting, profile, apiKey, auto: savedAuto, today }: ApplyingProps) {
  // 스위치는 누르는 대로 바로 바뀌고, 저장은 뒤따라 한다.
  const [auto, setAuto] = useState(savedAuto)
  // 다시 불러오기를 누른 횟수. 바뀌면 안에 넣은 페이지를 새로 연다.
  const [reloads, setReloads] = useState(0)
  // 확장 프로그램은 화면이 열릴 때 표시를 남긴다. 설치한 뒤에는 새로고침해야 보인다.
  const [extension] = useState(extensionVersion)
  // 채우는 중이면 채우는 방식. plain은 이름이 같은 칸만 채우기, agent는 AI 자동입력이다.
  const [filling, setFilling] = useState<'plain' | 'agent' | null>(null)
  const [result, setResult] = useState<FillResult | null>(null)
  // AI가 스스로 채우기를 멈춘 이유. 멈추면 자동입력을 눌러야 AI가 다시 채운다.
  const [aiPaused, setAiPaused] = useState<'limit' | 'failed' | null>(null)
  const running = useRef<AbortController | null>(null)
  // 한 번에 한 가지 일만 하도록 적어 두는 것들. seen은 이미 본 칸이다.
  const work = useRef({ busy: false, changed: false, pressed: false, seen: new Set<string>(), aiRuns: 0, aiStopped: false })
  // 양식이 바뀌었다는 알림을 받았을 때 부를, 지금 화면의 내용을 아는 함수
  const onChanged = useRef(() => {})

  const site = sourceName(posting.url)
  const embedded = canEmbed(posting.url, location.origin)
  // 사람인, 잡코리아, 링커리어가 아닌 사이트면 그 사이트("https://사이트"). 확장 프로그램은 허용받아야 이 사이트에 닿는다.
  const more = otherSite(posting.url, location.origin)
  const moreName = more?.replace('https://', '')
  const entries = buildAutofillEntries(profile)
  const { items, values } = agentItems(profile)

  // 예전 확장 프로그램(1.0.0)은 이름이 같은 칸 채우기만 하고, 1.1.0은 눌러야만 채운다. 다른 사이트는 1.3.0부터 닿는다.
  const agentReady = extension !== null && versionAtLeast(extension, AGENT_EXTENSION_VERSION)
  const autoReady = extension !== null && versionAtLeast(extension, AUTO_EXTENSION_VERSION)
  const sitesReady = extension !== null && versionAtLeast(extension, SITES_EXTENSION_VERSION)
  // 1.4.0부터는 지원서가 열린 탭에서 확장 프로그램의 아이콘을 누르면 어느 사이트든 채운다.
  const popupReady = extension !== null && versionAtLeast(extension, POPUP_EXTENSION_VERSION)
  // 1.5.0부터는 아이콘을 눌러 채울 때도, 키를 넣어 두었으면 Claude가 양식을 읽고 채운다.
  const iconAiReady = extension !== null && versionAtLeast(extension, ICON_AI_EXTENSION_VERSION)
  // 다른 사이트를 채워도 된다고 허용받았는지. null은 아직 모름, asked는 방금 물었는데 사용자가 거절했거나 묻지 못한 것이다.
  const [access, setAccess] = useState<{ allowed: boolean | null; asked: 'denied' | 'failed' | null }>({
    allowed: null,
    asked: null,
  })
  // 확장 프로그램이 이 공고의 사이트에 닿을 수 있는지
  const reachable = embedded && (more === undefined || (sitesReady && access.allowed === true))
  const agentOn = reachable && agentReady && apiKey !== ''
  const autoOn = reachable && autoReady && auto && entries.length > 0

  // 다른 사이트면 허용받았는지 알아보고, 허용이 바뀌면(링크를 열 때 뜬 브라우저의 물음에 답했을 때) 다시 알아본다.
  useEffect(() => {
    if (more === undefined || !sitesReady) return
    let stopped = false
    const check = () =>
      void siteAllowed(more).then((allowed) => {
        if (!stopped) setAccess((now) => (now.allowed === allowed ? now : { allowed, asked: allowed ? null : now.asked }))
      })
    check()
    const stop = onAccessChanged(check)
    return () => {
      stopped = true
      stop()
    }
  }, [more, sitesReady])

  /** 이 사이트를 채워도 되는지 브라우저가 사용자에게 묻게 한다. 누른 직후에 불러야 한다. */
  const askAccess = async () => {
    if (more === undefined) return
    const allowed = await allowSite(more)
    setAccess({ allowed: allowed === true, asked: allowed === true ? null : allowed === false ? 'denied' : 'failed' })
  }

  /** 이름이 같은 빈 칸만 채운다. quiet이면 채운 칸이 없을 때 아무 말도 하지 않는다. */
  const plainFill = async (quiet: boolean) => {
    setFilling('plain')
    const notice = fillNotice(await fillEmbeddedPages(entries))
    if (notice.done || !quiet) setResult({ ...notice, log: [], summary: null })
    setFilling(null)
  }

  /** Claude가 양식을 보고 채우게 한다. 끝까지 했으면 true. quiet이면 채운 칸이 없을 때 경고하지 않는다. */
  const agentFill = async (quiet: boolean): Promise<boolean> => {
    const controller = new AbortController()
    running.current = controller
    const log: string[] = []
    const filled = new Set<string>()
    const told = () => {
      if (autoReady && filled.size > 0) void tellPages(pageNote([...filled]))
    }

    setFilling('agent')
    setResult({ done: null, text: null, log: [], summary: null })
    try {
      const outcome = await runFormAgent({
        apiKey,
        items,
        // 내 정보의 내용은 확장 프로그램에만 건넨다. Claude를 부르는 쪽에는 항목 이름만 간다.
        pages: embeddedPages(values),
        signal: controller.signal,
        onProgress: (event) => {
          if (event.kind === 'filled') filled.add(event.item)
          log.push(agentLogLine(event))
          setResult({ done: null, text: null, log: [...log], summary: null })
        },
      })
      const notice = agentNotice(outcome)
      const quietly = quiet && !notice.done
      setResult({
        done: quietly ? null : notice.done,
        text: quietly ? null : notice.text,
        log: [...log],
        summary: outcome.summary || null,
      })
      told()
      return true
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'AI 자동입력을 하다가 문제가 생겼습니다.'
      setResult({ done: false, text: agentFailure(reason, [...filled]), log: [...log], summary: null })
      told()
      return false
    } finally {
      if (running.current === controller) running.current = null
      setFilling(null)
    }
  }

  /** 지금 보이는 칸을 모두 본 것으로 적어 둔다. 같은 칸 때문에 다시 채우려 들지 않게 한다. */
  const remember = async () => {
    if (!agentReady) return
    const pages = await lookAtForms(Object.values(values))
    if (pages !== null) rememberFields(pages, work.current.seen)
  }

  /** 하던 일이 끝났을 때, 그동안 밀린 일(누른 것, 양식이 바뀐 것)을 한다. */
  const next = () => {
    const state = work.current
    state.busy = false
    if (state.pressed) void fillNow(agentOn)
    else if (state.changed) onChanged.current()
  }

  /** 자동입력을 눌렀을 때. withAgent가 거짓이면 AI 없이 이름이 같은 칸만 채운다. */
  const fillNow = async (withAgent: boolean) => {
    const state = work.current
    if (state.busy) {
      state.pressed = true
      return
    }
    state.busy = true
    state.pressed = false
    try {
      if (!withAgent) await plainFill(false)
      else if (await agentFill(false)) {
        // 눌러서 잘 됐으면 AI가 스스로 채우기를 다시 시작한다.
        state.aiRuns = 0
        state.aiStopped = false
        setAiPaused(null)
      }
      await remember()
    } finally {
      next()
    }
  }

  /** 채용 사이트 페이지에 지원서 칸이 새로 보였으면 누르지 않아도 채운다. */
  const fillIfNew = async () => {
    const state = work.current
    if (!autoOn) return
    if (state.busy) {
      state.changed = true
      return
    }
    state.busy = true
    state.changed = false
    try {
      const pages = await lookAtForms(Object.values(values))
      if (pages === null) return
      const fresh = freshFields(pages, state.seen)
      if (fresh.length === 0) return
      // 채우다가 잘못되어도 같은 칸으로 다시 시작하지 않게, 시작하기 전에 본 것으로 적어 둔다.
      rememberFields(pages, state.seen)

      // 새로 보인 칸이 여럿이면 Claude에게 맡긴다. 하나뿐이거나 AI가 멈췄으면 이름이 같은 칸만 채운다.
      if (agentOn && !state.aiStopped && fresh.length >= AI_MIN_FIELDS) {
        state.aiRuns += 1
        const finished = await agentFill(true)
        if (!finished || state.aiRuns >= MAX_AUTO_AI_RUNS) {
          state.aiStopped = true
          setAiPaused(finished ? 'limit' : 'failed')
        }
      } else {
        await plainFill(true)
      }
      await remember()
    } finally {
      next()
    }
  }

  // 알림을 듣는 쪽이 늘 지금의 내 정보와 키로 채우도록, 화면이 바뀔 때마다 함수를 갈아 둔다.
  useEffect(() => {
    onChanged.current = () => void fillIfNew()
  })

  // 켜져 있는 동안 양식이 바뀌었다는 알림을 듣는다. 이미 열려 있는 지원서가 있을 수 있으니 켜자마자 한 번 살핀다.
  useEffect(() => {
    if (!autoOn) return
    const stop = onPagesChanged(() => onChanged.current())
    onChanged.current()
    return stop
  }, [autoOn])

  // AI가 채우는 도중에 화면을 떠나면 멈춘다.
  useEffect(() => () => running.current?.abort(), [])

  const blocked = !embedded
    ? '이 공고는 이 화면 안에 열리지 않아 채울 페이지가 없습니다.'
    : extension === null
      ? NEEDS_EXTENSION
      : more !== undefined && !sitesReady
        ? `${SOURCE_NAMES}가 아닌 사이트는 확장 프로그램 ${SITES_EXTENSION_VERSION}부터 채울 수 있습니다. 아래에서 새 버전으로 바꿔 주세요.`
        : more !== undefined && access.allowed !== true
          ? `이 사이트(${moreName})는 아직 자동입력을 허용하지 않았습니다. 위의 허용 버튼을 눌러 주세요.${popupReady ? ' 새 탭에 연 지원서는 허용하지 않아도, 그 탭에서 확장 프로그램의 아이콘을 누르면 채워집니다.' : ''}`
          : entries.length === 0
        ? '저장된 인적사항이 없어 채울 내용이 없습니다.'
        : filling === 'agent'
          ? 'AI가 채용 사이트 페이지를 채우는 중입니다. 끝날 때까지 그 페이지는 그대로 두세요.'
          : filling === 'plain'
            ? '채용 사이트 페이지를 채우는 중입니다.'
            : null

  return (
    <Page
      title="지원하기"
      description="채용 사이트에서 지원서 작성 화면을 열면 저장해 둔 인적사항이 알아서 채워집니다. 제출은 내용을 확인한 뒤 직접 합니다."
      action={
        <Link to={answersPath(posting.url)} className={buttonClass.secondary}>
          지원서 채우기로
        </Link>
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <section className="overflow-hidden rounded-lg border border-stone-200 bg-white lg:col-start-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-stone-200 p-3">
            {/* 좁은 화면에서는 제목이 한 줄을 다 쓰고 버튼이 아래 줄로 내려간다. */}
            <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
              <DeadlineBadge daysLeft={posting.deadline === null ? null : daysUntil(posting.deadline, today)} />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm font-semibold">{posting.title}</h2>
                <p className="truncate text-xs text-stone-500">
                  {posting.company}
                  {site && site !== posting.company && ` · ${site}`}
                </p>
              </div>
            </div>
            {embedded && (
              <button type="button" onClick={() => setReloads((count) => count + 1)} className={buttonClass.secondary}>
                다시 불러오기
              </button>
            )}
            <a href={posting.url} target="_blank" rel="noreferrer" className={buttonClass.secondary}>
              새 탭에서 열기
            </a>
          </div>
          {/* 주소 줄. 다른 공고나 지원서 화면의 링크를 직접 넣어 이 화면에서 연다. */}
          <LinkOpen compact />

          {embedded ? (
            <>
              {more === undefined ? (
                <p id="frame-note" className="border-b border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-600">
                  아래는 {site}의 공고 페이지입니다. 지원서 작성과 제출은 이 페이지에서 직접 합니다. 페이지가
                  나오지 않으면 다시 불러오기를, 로그인이 되지 않거나 눌러도 반응이 없는 버튼이 있으면 새 탭에서
                  열기를 누르세요.
                  {autoReady &&
                    ` 새 탭이나 새 창에 열린 ${SOURCE_NAMES} 페이지의 지원서도 이 화면을 열어 둔 동안 같이 채워집니다.`}
                </p>
              ) : (
                <p id="frame-note" className="border-b border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-600">
                  아래는 {moreName}의 페이지입니다. 지원서 작성과 제출은 이 페이지에서 직접 합니다.{' '}
                  <b className="font-medium text-stone-800">
                    아래가 비어 있거나 연결을 거부했다고 나오면, 이 사이트가 다른 사이트 안에 열리는 것을 막아 둔
                    것입니다. 그때는 새 탭에서 열기를 누르세요.
                    {popupReady &&
                      ' 새 탭에 지원서가 열리면 브라우저의 apply-desk 자동입력 아이콘을 눌러 채웁니다.'}
                  </b>
                  {reachable &&
                    autoReady &&
                    ' 새 탭이나 새 창에 연 이 사이트의 지원서도 이 화면을 열어 둔 동안 같이 채워집니다.'}
                </p>
              )}
              <iframe
                // 다시 불러오기를 누르면 앞의 페이지를 남기지 않고 새로 연다.
                key={reloads}
                id="posting-frame"
                title={`${site ?? moreName ?? '채용 사이트'} 공고 페이지: ${posting.title}`}
                src={posting.url}
                sandbox={FRAME_ALLOWS}
                referrerPolicy="no-referrer"
                className="block h-[70dvh] min-h-96 w-full lg:h-[calc(100dvh-17rem)]"
              />
            </>
          ) : (
            <div id="frame-none" className="px-6 py-12 text-center text-sm text-stone-600">
              <p>
                이 공고의 주소는 이 화면 안에 열 수 없습니다. https로 시작하지 않는 주소이거나, 예시 공고처럼
                실제로는 없는 주소입니다.
              </p>
              <p className="mt-2">
                <Link to={answersPath(posting.url)} className="font-medium text-stone-900 underline">
                  지원서 채우기
                </Link>
                에서 양식을 채우거나, 위의 새 탭에서 열기를 누르세요. 새 탭에 연 그 사이트의 지원서는{' '}
                {popupReady ? (
                  <>
                    그 탭에서 브라우저의 <b className="font-medium">apply-desk 자동입력</b> 아이콘을 눌러 채웁니다.
                  </>
                ) : (
                  <>
                    오른쪽 <b className="font-medium">채용 사이트에서 바로 채우기</b>의 즐겨찾기 버튼으로 채웁니다.
                  </>
                )}
              </p>
            </div>
          )}
        </section>

        <ProfilePanel
          profile={profile}
          blocked={blocked}
          notice={result?.text ?? null}
          noticeIsWarning={result?.done === false}
          onAutofill={() => void fillNow(agentOn)}
          lead={
            <>
              {more !== undefined && sitesReady && access.allowed !== null && (
                <div
                  id="site-access"
                  className={`mt-4 rounded-md border p-3 text-sm ${access.allowed ? 'border-stone-200 bg-stone-50' : 'border-amber-300 bg-amber-50'}`}
                >
                  {access.allowed ? (
                    <p className="text-xs text-stone-600">
                      <b className="font-medium text-stone-900">{moreName}</b>에서 자동입력을 쓰도록 허용되어 있습니다.
                      브라우저의 확장 프로그램 설정(사이트 액세스)에서 언제든 거둘 수 있습니다.
                    </p>
                  ) : (
                    <>
                      <p className="font-medium text-stone-900">이 사이트는 아직 자동입력을 허용하지 않았습니다</p>
                      <p className="mt-1 text-xs text-stone-700">
                        확장 프로그램은 {SOURCE_NAMES}에만 처음부터 닿습니다. <b className="font-medium">{moreName}</b>
                        의 칸을 채우려면 한 번 허용해 주세요. 누르면 브라우저가 허용할지 묻습니다.
                        {popupReady &&
                          ' 허용하지 않아도, 새 탭에 연 지원서는 그 탭에서 확장 프로그램의 아이콘을 누르면 채워집니다.'}
                      </p>
                      <button type="button" id="allow-site" onClick={() => void askAccess()} className={`mt-3 ${buttonClass.primary}`}>
                        이 사이트에서 자동입력 허용
                      </button>
                      {access.asked && (
                        <p id="allow-problem" role="alert" className="mt-2 text-xs text-amber-900">
                          {access.asked === 'denied'
                            ? '허용하지 않았습니다. 다시 누르면 브라우저가 다시 묻습니다.'
                            : '브라우저의 답을 받지 못했습니다. 이 화면을 새로고침한 뒤 다시 눌러 보세요.'}
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
              {embedded && autoReady && (
                <div id="auto-fill-box" className="mt-4 rounded-md border border-stone-200 bg-stone-50 p-3 text-sm">
                  <label className="flex items-start gap-2 font-medium text-stone-900">
                    <input
                      type="checkbox"
                      id="auto-fill"
                      checked={auto}
                      onChange={(event) => {
                        setAuto(event.target.checked)
                        void saveAutoFill(event.target.checked)
                      }}
                      className="mt-1"
                    />
                    지원서 칸이 보이면 알아서 채우기
                  </label>
                  <p id="auto-fill-state" className="mt-1 text-xs text-stone-600">
                    {!auto
                      ? '꺼져 있습니다. 아래의 자동입력을 눌러야 채웁니다.'
                      : entries.length === 0
                        ? '저장된 인적사항이 없어 채울 내용이 없습니다. 내 정보를 먼저 적어 주세요.'
                        : !reachable
                          ? '켜져 있습니다. 이 사이트를 허용하면, 지원서 칸이 보일 때 누르지 않아도 바로 채웁니다.'
                          : `켜져 있습니다. 왼쪽 페이지나 다른 탭·창에 열린 ${more === undefined ? SOURCE_NAMES : `${moreName}, ${SOURCE_NAMES}`} 페이지에 지원서 칸이 보이면, 누르지 않아도 바로 채웁니다. 채우는 동안 이 화면은 닫지 말고 열어 두세요.`}
                  </p>
                  {auto && aiPaused && (
                    <p id="auto-ai-paused" className="mt-1 text-xs text-amber-900">
                      {aiPaused === 'limit'
                        ? `AI가 스스로 채우기를 ${MAX_AUTO_AI_RUNS}번 해서 멈췄습니다.`
                        : 'AI가 채우다가 문제가 생겨 스스로 채우기를 멈췄습니다.'}{' '}
                      새로 보이는 칸은 이름이 같은 것만 채웁니다. 자동입력을 누르면 AI가 다시 채웁니다.
                    </p>
                  )}
                </div>
              )}
            </>
          }
        >
          {embedded && extension === null && <ExtensionInstall />}
          {embedded && extension !== null && (
            <>
              <p id="extension-ready" className="mt-2 text-xs text-stone-500">
                자동입력 확장 프로그램({extension})이 연결되어 있습니다.{' '}
                {agentOn
                  ? 'Claude가 지원서 양식을 읽고 내 정보를 알맞은 칸에 넣습니다.'
                  : '이름이 내 정보 항목과 같은 빈 칸을 채웁니다.'}{' '}
                이미 내용이 있는 칸은 건드리지 않고 제출도 하지 않습니다.
                {popupReady &&
                  (!iconAiReady
                    ? ' 다른 탭에 연 지원서는 어느 사이트든, 그 탭에서 브라우저의 apply-desk 자동입력 아이콘을 누르면 채워집니다.'
                    : apiKey !== ''
                      ? ' 다른 탭에 연 지원서는 어느 사이트든, 그 탭에서 브라우저의 apply-desk 자동입력 아이콘을 누르면 Claude가 그 페이지의 양식을 읽고 채웁니다. 이 화면을 열어 두지 않아도 됩니다.'
                      : ' 다른 탭에 연 지원서는 어느 사이트든, 그 탭에서 브라우저의 apply-desk 자동입력 아이콘을 누르면 이름이 같은 칸이 채워집니다. Claude API 키를 넣어 두면 그때도 Claude가 양식을 읽고 채웁니다.')}
              </p>
              <AgentBox
                apiKey={apiKey}
                extensionReady={agentReady}
                running={filling === 'agent'}
                log={result?.log ?? []}
                summary={result?.summary ?? null}
                onStop={() => running.current?.abort()}
                onPlainFill={() => void fillNow(false)}
                plainBlocked={blocked !== null}
              />
              {/* 설치된 것이 지금 버전보다 낮으면 새 버전을 받는 곳을 보여 준다. */}
              {extension !== null && !versionAtLeast(extension, EXTENSION_VERSION) && <ExtensionInstall update />}
            </>
          )}
        </ProfilePanel>
      </div>
    </Page>
  )
}
