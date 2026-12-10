import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { buttonClass } from '../components/buttonClass.ts'
import { fieldClass } from '../components/fieldClass.ts'
import ImportOutcome, { type Outcome } from '../components/ImportOutcome.tsx'
import { deleteApiKey, loadApiKey, saveApiKey, savePostings } from '../db.ts'
import { COLLECTED_AT, countCollected, findCollected } from '../domain/collected.ts'
import { CATEGORY_EXAMPLES } from '../domain/searchPrompt.ts'
import { SOURCE_NAMES } from '../domain/sources.ts'
import { CollectError, collectPostings, RELAY } from '../liveCollect.ts'
import { searchPostings, type SearchProgress } from '../postingSearch.ts'
import type { SearchArrival } from './AnswersPage.tsx'

const KEY_PAGE = 'https://platform.claude.com/settings/keys'

/** 화면에 보여 줄 중계 서비스의 주소. "r.jina.ai" */
const RELAY_NAME = new URL(RELAY).hostname

/**
 * 분야를 적고 공고 찾기를 누르면 세 채용 사이트에서 그 분야의 인턴 공고를 지금 모아 저장하는 칸.
 * API 키 없이 된다. 세 사이트를 모두 받지 못하면 Claude가 찾아 둔 공고에서 고른다.
 */
export default function AutoSearch() {
  const [category, setCategory] = useState('')
  // 모으는 중이면 지금까지 받은 사이트의 이름, 아니면 null
  const [received, setReceived] = useState<string[] | null>(null)
  // 넘어가지 않고 이 화면에서 알려 줄 일. 첫 줄이 요지이고 나머지는 사이트별 사정이다.
  const [notice, setNotice] = useState<string[] | null>(null)
  const [today] = useState(() => new Date())
  const running = useRef<AbortController | null>(null)
  const navigate = useNavigate()

  // 모으는 도중에 화면을 떠나면 요청을 끊는다.
  useEffect(() => () => running.current?.abort(), [])

  const collecting = received !== null

  /** 세 사이트에서 지금 모은다. 세 사이트를 모두 받지 못했으면 찾아 둔 공고에서 고른다. */
  const collect = async (wanted: string, signal: AbortSignal) => {
    try {
      return await collectPostings({ category: wanted, today, signal, onProgress: setReceived })
    } catch (error) {
      if (signal.aborted || !(error instanceof CollectError)) throw error
      const postings = findCollected(wanted, today)
      if (postings.length === 0) {
        throw new Error(`지금은 채용 사이트에서 공고를 모으지 못했습니다 (${error.message}). 잠시 뒤에 다시 해 주세요.`, {
          cause: error,
        })
      }
      const note = `지금은 채용 사이트에서 공고를 모으지 못해서 (${error.message}), ${COLLECTED_AT}에 찾아 둔 공고에서 골랐습니다.`
      return { postings, errors: [note] }
    }
  }

  const find = async (event: FormEvent) => {
    event.preventDefault()
    const wanted = category.trim()
    if (!wanted || collecting) return

    const controller = new AbortController()
    running.current = controller
    setNotice(null)
    setReceived([])
    try {
      const { postings, errors } = await collect(wanted, controller.signal)
      if (postings.length === 0) {
        setNotice([`"${wanted}"에 맞는 인턴 공고를 찾지 못했습니다. 분야를 다르게 적어 보세요.`, ...errors])
        return
      }
      const saved = await savePostings(postings)
      // 공고를 골라 지원서를 채우는 화면으로 바로 넘어간다.
      const arrival: SearchArrival = {
        outcome: { ...saved, errors: [], notes: errors },
        found: postings.map((posting) => posting.url),
      }
      void navigate('/answers', { state: arrival })
    } catch (error) {
      if (controller.signal.aborted) setNotice(['찾기를 중단했습니다.'])
      else setNotice([error instanceof Error ? error.message : '공고를 모으다가 문제가 생겼습니다.'])
    } finally {
      if (running.current === controller) running.current = null
      setReceived(null)
    }
  }

  return (
    <section className="rounded-lg border border-stone-200 bg-white p-5">
      <h2 className="font-semibold">자동으로 찾기</h2>
      <p className="mt-1 text-sm text-stone-600">
        분야를 적고 공고 찾기를 누르면 {SOURCE_NAMES}에서 그 분야의 인턴 공고를 지금 모아 저장하고,
        공고를 골라 지원서를 채우는 화면으로 넘어갑니다. API 키가 필요 없고 15초쯤 걸립니다.
      </p>
      <p id="collect-note" className="mt-1 mb-4 text-xs text-stone-500">
        채용 사이트의 페이지는 중계 서비스({RELAY_NAME})를 거쳐 받습니다. 이때 적은 분야만 나가고, 내
        정보와 답안은 보내지 않습니다. 세 사이트를 모두 받지 못하면 {COLLECTED_AT}에 찾아 둔 공고{' '}
        {countCollected(today)}개에서 고릅니다.
      </p>

      <form onSubmit={find}>
        <label htmlFor="category" className="block text-sm font-medium">
          분야
        </label>
        <input
          id="category"
          value={category}
          onChange={(e) => {
            setCategory(e.target.value)
            setNotice(null)
          }}
          placeholder="예: 백엔드 개발, 콘텐츠 마케팅"
          className={`mt-1 ${fieldClass}`}
        />
        <div className="mt-2 flex flex-wrap gap-2">
          {CATEGORY_EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => {
                setCategory(example)
                setNotice(null)
              }}
              className="rounded-full border border-stone-300 px-3 py-1 text-xs text-stone-700 hover:bg-stone-100"
            >
              {example}
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="submit" disabled={!category.trim() || collecting} className={buttonClass.primary}>
            {collecting ? '모으는 중' : '공고 찾기'}
          </button>
          {collecting && (
            <button type="button" onClick={() => running.current?.abort()} className={buttonClass.secondary}>
              중단
            </button>
          )}
        </div>
      </form>

      {received && (
        <p id="collect-progress" role="status" className="mt-4 rounded-md bg-stone-100 px-3 py-2 text-sm text-stone-700">
          {SOURCE_NAMES}에서 공고를 모으고 있습니다.{' '}
          {received.length > 0 ? `받은 곳: ${received.join(', ')}.` : '15초쯤 걸립니다.'}
        </p>
      )}
      {notice && (
        <div id="collect-notice" role="status" className="mt-4 rounded-md bg-stone-100 px-3 py-2 text-sm text-stone-700">
          <p>{notice[0]}</p>
          {notice.length > 1 && (
            <ul className="mt-1 list-disc pl-5">
              {notice.slice(1).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      <LiveSearch category={category} />
    </section>
  )
}

/**
 * 위에 적은 분야로 Claude가 웹 검색을 해서 공고를 찾게 하는 칸. 내 Claude API 키가 있어야 하고 사용료가 든다.
 * 위의 공고 찾기가 되지 않거나 맞는 공고가 나오지 않을 때 쓴다.
 */
function LiveSearch({ category }: { category: string }) {
  // 읽는 중이면 undefined, 저장한 키가 없으면 빈 글
  const apiKey = useLiveQuery(async () => (await loadApiKey()) ?? '')
  const [progress, setProgress] = useState<SearchProgress | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const running = useRef<AbortController | null>(null)
  const navigate = useNavigate()

  // 찾는 도중에 화면을 떠나면 요청을 끊는다.
  useEffect(() => () => running.current?.abort(), [])

  const searching = progress !== null

  const search = async () => {
    if (!apiKey || !category.trim() || searching) return

    const controller = new AbortController()
    running.current = controller
    setOutcome(null)
    setFailure(null)
    setProgress({ searches: 0, pages: 0 })
    try {
      const { postings, errors } = await searchPostings({
        apiKey,
        category,
        today: new Date(),
        signal: controller.signal,
        onProgress: setProgress,
      })
      const saved = await savePostings(postings)
      const outcome = { ...saved, errors }
      if (postings.length === 0) {
        setOutcome(outcome)
        return
      }
      // 찾은 공고가 있으면 공고를 골라 지원서를 채우는 화면으로 바로 넘어간다.
      const arrival: SearchArrival = { outcome, found: postings.map((posting) => posting.url) }
      void navigate('/answers', { state: arrival })
    } catch (error) {
      if (controller.signal.aborted) setFailure('찾기를 중단했습니다.')
      else setFailure(error instanceof Error ? error.message : '공고를 찾다가 문제가 생겼습니다.')
    } finally {
      if (running.current === controller) running.current = null
      setProgress(null)
    }
  }

  return (
    <details id="live-search" className="mt-6 border-t border-stone-200 pt-4">
      <summary className="cursor-pointer text-sm font-medium">Claude가 웹 검색으로 찾기 (내 Claude API 키 필요)</summary>
      <p className="mt-2 text-sm text-stone-600">
        위에 적은 분야로 Claude가 {SOURCE_NAMES}에서 웹 검색으로 공고를 찾습니다. 위의 공고 찾기가 되지
        않거나 맞는 공고가 나오지 않을 때 씁니다. 다른 사이트의 공고는 저장하지 않습니다. 몇 분 걸릴 수
        있습니다.
      </p>

      {apiKey !== undefined && <ApiKey apiKey={apiKey} locked={searching} />}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void search()}
          disabled={!apiKey || !category.trim() || searching}
          className={buttonClass.secondary}
        >
          {searching ? '찾는 중' : 'Claude로 찾기'}
        </button>
        {searching && (
          <button type="button" onClick={() => running.current?.abort()} className={buttonClass.secondary}>
            중단
          </button>
        )}
        {!category.trim() && <span className="text-xs text-stone-500">위에 분야를 먼저 적어 주세요.</span>}
      </div>

      {progress && (
        <p role="status" className="mt-4 rounded-md bg-stone-100 px-3 py-2 text-sm text-stone-700">
          공고를 찾고 있습니다. 지금까지 웹 검색 {progress.searches}번, 페이지 {progress.pages}개를
          확인했습니다.
        </p>
      )}
      {failure && (
        <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
          {failure}
        </p>
      )}
      {outcome && <ImportOutcome outcome={outcome} />}
    </details>
  )
}

/** Claude API 키를 넣고 지우는 칸. 키는 이 브라우저에만 저장한다. */
function ApiKey({ apiKey, locked }: { apiKey: string; locked: boolean }) {
  const [draft, setDraft] = useState('')

  if (apiKey) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">Claude API 키</span>
        <span className="font-mono text-stone-600">{mask(apiKey)}</span>
        <span className="text-stone-500">이 브라우저에 저장됨</span>
        <button
          type="button"
          onClick={() => void deleteApiKey()}
          disabled={locked}
          className={buttonClass.secondary}
        >
          키 지우기
        </button>
      </div>
    )
  }

  const save = () => {
    void saveApiKey(draft)
    setDraft('')
  }

  return (
    <div className="mt-4">
      <label htmlFor="apiKey" className="block text-sm font-medium">
        Claude API 키
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id="apiKey"
          type="password"
          autoComplete="off"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // 키를 넣고 Enter를 누르면 찾기가 아니라 키 저장을 한다.
            if (e.key !== 'Enter') return
            e.preventDefault()
            if (draft.trim()) save()
          }}
          placeholder="sk-ant-..."
          className={fieldClass}
        />
        <button type="button" onClick={save} disabled={!draft.trim()} className={buttonClass.secondary}>
          키 저장
        </button>
      </div>
      <p className="mt-2 text-xs text-stone-500">
        키는{' '}
        <a href={KEY_PAGE} target="_blank" rel="noreferrer" className="underline">
          Claude 콘솔
        </a>
        에서 만듭니다. 이 브라우저에만 저장하고, 공고를 찾을 때 Claude API(Anthropic)로만 보냅니다.
        찾을 때마다 내 계정에 API 사용료가 듭니다. 보내는 내용은 분야뿐이고, 내 정보와 답안은 보내지
        않습니다.
      </p>
    </div>
  )
}

/** 키 전체가 화면에 보이지 않게 끝 네 글자만 남긴다. */
function mask(key: string): string {
  return `…${key.slice(-4)}`
}
