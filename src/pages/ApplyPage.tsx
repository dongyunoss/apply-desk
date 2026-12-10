import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { buttonClass } from '../components/buttonClass.ts'
import DeadlineBadge from '../components/DeadlineBadge.tsx'
import Page, { EmptyState } from '../components/Page.tsx'
import { db, loadApiKey, loadProfile } from '../db.ts'
import { agentFailure, agentLogLine, agentNotice } from '../domain/agentNotice.ts'
import { agentItems } from '../domain/agentPrompt.ts'
import { buildAutofillEntries } from '../domain/autofillBookmarklet.ts'
import { daysUntil } from '../domain/deadline.ts'
import { fillNotice } from '../domain/extensionFill.ts'
import { canEmbed, SOURCE_NAMES, sourceName } from '../domain/sources.ts'
import { AGENT_EXTENSION_VERSION, versionAtLeast } from '../extension/extensionFiles.ts'
import { embeddedPages, extensionVersion, fillEmbeddedPages } from '../extensionBridge.ts'
import { runFormAgent } from '../formAgent.ts'
import { answersPath } from '../paths.ts'
import AgentBox from './AgentBox.tsx'
import ExtensionInstall from './ExtensionInstall.tsx'
import ProfilePanel from './ProfilePanel.tsx'

/**
 * 안에 넣은 채용 사이트 페이지에 허락하는 일.
 * 그 사이트의 스크립트, 로그인(자기 쿠키), 양식 제출, 새 창, 알림창, 첨부 파일 내려받기는 되고,
 * 이 앱의 화면을 다른 주소로 바꾸는 것(allow-top-navigation)은 뺐다.
 */
const FRAME_ALLOWS =
  'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads'

/**
 * 확장 프로그램 없이는 자동입력을 누를 수 없는 이유.
 * 브라우저는 한 사이트의 페이지가 다른 사이트의 페이지를 읽거나 고치지 못하게 막는다(동일 출처 정책).
 * 그 일은 브라우저에 설치한 확장 프로그램만 할 수 있다.
 */
const NEEDS_EXTENSION =
  '왼쪽에 열린 채용 사이트의 칸은 브라우저가 막고 있어 이 앱만으로는 채울 수 없습니다. 아래의 자동입력 확장 프로그램을 설치하면 이 버튼이 눌립니다.'

/**
 * 지원하기 화면. 왼쪽에 공고가 올라온 채용 사이트의 페이지를 앱 안에서 열고, 오른쪽에 저장된 인적사항을 둔다.
 * 자동입력 확장 프로그램이 설치되어 있으면, 자동입력을 눌러 왼쪽 페이지의 빈 칸에 인적사항을 채운다.
 * Claude API 키까지 넣어 두면 자동입력을 AI가 한다. Claude가 왼쪽 양식을 보고 어느 칸에 무엇을 넣을지 정하고,
 * 확장 프로그램이 그대로 넣는다. 키가 없으면 이름이 같은 빈 칸만 채운다.
 *
 * 저장해 둔 공고 가운데 사람인, 잡코리아, 링커리어의 공고만 안에 넣는다. 주소만 바꿔서 아무 사이트나
 * 이 앱 안에 띄우게 할 수는 없다.
 */
export default function ApplyPage() {
  const [params] = useSearchParams()
  const url = params.get('url')
  const [today] = useState(() => new Date())
  // 다시 불러오기를 누른 횟수. 바뀌면 안에 넣은 페이지를 새로 연다.
  const [reloads, setReloads] = useState(0)
  // 확장 프로그램은 화면이 열릴 때 표시를 남긴다. 설치한 뒤에는 새로고침해야 보인다.
  const [extension] = useState(extensionVersion)
  // 채우는 중이면 채우는 방식. plain은 이름이 같은 칸만 채우기, agent는 AI 자동입력이다.
  const [filling, setFilling] = useState<'plain' | 'agent' | null>(null)
  // 자동입력 결과. 다른 공고로 넘어가면 보이지 않게 어느 공고의 결과인지 같이 둔다.
  // log는 AI가 한 일, summary는 Claude가 마지막에 남긴 정리다.
  const [result, setResult] = useState<{
    url: string
    done: boolean | null
    text: string | null
    log: string[]
    summary: string | null
  } | null>(null)
  const running = useRef<AbortController | null>(null)

  // AI가 채우는 도중에 화면을 떠나면 멈춘다.
  useEffect(() => () => running.current?.abort(), [])

  // 주소를 같이 돌려받아, 공고가 바뀐 직후 앞 공고의 페이지가 잠깐 보이지 않게 한다.
  const data = useLiveQuery(
    async () => ({
      url,
      posting: url === null ? undefined : await db.postings.get(url),
      profile: await loadProfile(),
      apiKey: (await loadApiKey()) ?? '',
    }),
    [url],
  )

  if (data === undefined || data.url !== url) return null
  const { posting, profile, apiKey } = data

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

  const site = sourceName(posting.url)
  const embedded = canEmbed(posting.url)
  const entries = buildAutofillEntries(profile)
  const shown = result?.url === posting.url ? result : null

  const blocked = !embedded
    ? '이 공고는 이 화면 안에 열리지 않아 채울 페이지가 없습니다.'
    : extension === null
      ? NEEDS_EXTENSION
      : entries.length === 0
        ? '저장된 인적사항이 없어 채울 내용이 없습니다.'
        : filling === 'agent'
          ? 'AI가 왼쪽 페이지를 채우는 중입니다. 끝날 때까지 왼쪽 페이지는 그대로 두세요.'
          : filling === 'plain'
            ? '왼쪽 페이지를 채우는 중입니다.'
            : null

  // 예전 확장 프로그램(1.0.0)은 이름이 같은 칸 채우기만 한다.
  const agentReady = extension !== null && versionAtLeast(extension, AGENT_EXTENSION_VERSION)
  const agentOn = embedded && agentReady && apiKey !== ''

  /** 이름이 같은 빈 칸만 채운다. */
  const plainFill = async () => {
    setFilling('plain')
    const answer = await fillEmbeddedPages(entries)
    setResult({ url: posting.url, ...fillNotice(answer), log: [], summary: null })
    setFilling(null)
  }

  /** Claude가 왼쪽 양식을 보고 채우게 한다. */
  const agentFill = async () => {
    const controller = new AbortController()
    running.current = controller
    const { items, values } = agentItems(profile)
    const log: string[] = []
    const filled = new Set<string>()
    const show = (done: boolean | null, text: string | null, summary: string | null = null) =>
      setResult({ url: posting.url, done, text, log: [...log], summary })

    setFilling('agent')
    show(null, null)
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
          show(null, null)
        },
      })
      const notice = agentNotice(outcome)
      show(notice.done, notice.text, outcome.summary || null)
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'AI 자동입력을 하다가 문제가 생겼습니다.'
      show(false, agentFailure(reason, [...filled]))
    } finally {
      if (running.current === controller) running.current = null
      setFilling(null)
    }
  }

  return (
    <Page
      title="지원하기"
      description="왼쪽에서 채용 사이트의 공고 페이지를 보고, 오른쪽의 저장된 인적사항을 자동입력이나 복사로 지원서에 넣습니다."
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
                  {site && ` · ${site}`}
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

          {embedded ? (
            <>
              <p id="frame-note" className="border-b border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-600">
                아래는 {site}의 공고 페이지입니다. 지원서 작성과 제출은 이 페이지에서 직접 합니다. 페이지가
                나오지 않으면 다시 불러오기를, 로그인이 되지 않거나 눌러도 반응이 없는 버튼이 있으면 새 탭에서
                열기를 누르세요.
              </p>
              <iframe
                // 공고가 바뀌거나 다시 불러오기를 누르면 앞의 페이지를 남기지 않고 새로 연다.
                key={`${posting.url} ${reloads}`}
                id="posting-frame"
                title={`${site ?? '채용 사이트'} 공고 페이지: ${posting.title}`}
                src={posting.url}
                sandbox={FRAME_ALLOWS}
                referrerPolicy="no-referrer"
                className="block h-[70dvh] min-h-96 w-full lg:h-[calc(100dvh-17rem)]"
              />
            </>
          ) : (
            <div id="frame-none" className="px-6 py-12 text-center text-sm text-stone-600">
              <p>
                이 공고는 {SOURCE_NAMES}의 공고가 아니어서 이 화면 안에서 열 수 있는지 확인하지 못했습니다.
                예시 공고는 가상의 공고라 공고 페이지가 없습니다.
              </p>
              <p className="mt-2">
                <Link to={answersPath(posting.url)} className="font-medium text-stone-900 underline">
                  지원서 채우기
                </Link>
                에서 양식을 채우거나, 위의 새 탭에서 열기를 누르세요.
              </p>
            </div>
          )}
        </section>

        <ProfilePanel
          profile={profile}
          blocked={blocked}
          notice={shown?.text ?? null}
          noticeIsWarning={shown?.done === false}
          onAutofill={() => void (agentOn ? agentFill() : plainFill())}
        >
          {embedded && extension === null && <ExtensionInstall />}
          {embedded && extension !== null && (
            <>
              <p id="extension-ready" className="mt-2 text-xs text-stone-500">
                자동입력 확장 프로그램({extension})이 연결되어 있습니다.{' '}
                {agentOn
                  ? '누르면 Claude가 왼쪽 양식을 읽고 내 정보를 알맞은 칸에 넣습니다.'
                  : '누르면 왼쪽 페이지에서 이름이 내 정보 항목과 같은 빈 칸을 채웁니다.'}{' '}
                이미 내용이 있는 칸은 건드리지 않고 제출도 하지 않습니다.
              </p>
              <AgentBox
                apiKey={apiKey}
                extensionReady={agentReady}
                running={filling === 'agent'}
                log={shown?.log ?? []}
                summary={shown?.summary ?? null}
                onStop={() => running.current?.abort()}
                onPlainFill={() => void plainFill()}
                plainBlocked={blocked !== null}
              />
              {!agentReady && <ExtensionInstall update />}
            </>
          )}
        </ProfilePanel>
      </div>
    </Page>
  )
}
