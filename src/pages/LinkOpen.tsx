import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { buttonClass } from '../components/buttonClass.ts'
import { fieldClass, invalidFieldClass } from '../components/fieldClass.ts'
import { db, savePostings } from '../db.ts'
import { postingFromLink } from '../domain/directLink.ts'
import { otherSite, SOURCE_NAMES } from '../domain/sources.ts'
import { SITES_EXTENSION_VERSION, versionAtLeast } from '../extension/extensionFiles.ts'
import { allowSite, extensionVersion } from '../extensionBridge.ts'
import { applyPath } from '../paths.ts'

interface LinkOpenProps {
  /** 지원하기 화면의 주소 줄처럼, 설명 없이 한 줄로 둔다. */
  compact?: boolean
}

/**
 * 링크로 바로 열기. 찾은 공고가 아니어도, 직접 넣은 링크를 공고로 저장하고 지원하기 화면에서 연다.
 *
 * 지원하기 화면은 저장해 둔 공고만 연다. 여기서 사용자가 직접 링크를 넣고 열기를 눌러야 저장되므로,
 * 남이 만든 앱 주소만으로 아무 사이트나 이 앱 안에 띄우게 할 수는 없다.
 *
 * 사람인, 잡코리아, 링커리어가 아닌 사이트의 링크면, 열기를 누를 때 자동입력 확장 프로그램이 그 사이트를
 * 채워도 되는지 브라우저가 사용자에게 묻는다. 허용한 사이트만 채운다.
 */
export default function LinkOpen({ compact = false }: LinkOpenProps) {
  const [link, setLink] = useState('')
  const [name, setName] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const navigate = useNavigate()

  const open = async (event: FormEvent) => {
    event.preventDefault()
    const result = postingFromLink(link, name)
    if (!result.ok) {
      setProblem(result.problem)
      return
    }
    // 사람인, 잡코리아, 링커리어가 아닌 사이트면, 자동입력 확장 프로그램이 그 사이트를 채워도 되는지 브라우저가 묻게 한다.
    // 브라우저는 사용자가 누른 직후에만 물으므로 여기서 바로 청한다. 답은 기다리지 않는다. 지원하기 화면이 듣는다.
    const site = otherSite(result.posting.url, location.origin)
    const extension = extensionVersion()
    if (site !== undefined && extension !== null && versionAtLeast(extension, SITES_EXTENSION_VERSION)) void allowSite(site)

    // 이미 저장해 둔 공고의 주소면 그 공고를 그대로 연다. 그 공고의 제목과 양식 항목을 덮어쓰지 않는다.
    if ((await db.postings.get(result.posting.url)) === undefined) await savePostings([result.posting])
    setLink('')
    setName('')
    setProblem(null)
    await navigate(applyPath(result.posting.url))
  }

  const linkInput = (
    <input
      id="link-url"
      value={link}
      onChange={(e) => {
        setLink(e.target.value)
        setProblem(null)
      }}
      inputMode="url"
      autoComplete="off"
      spellCheck={false}
      aria-label={compact ? '열 링크' : undefined}
      aria-invalid={problem !== null}
      aria-describedby={problem !== null ? 'link-problem' : undefined}
      placeholder={compact ? '다른 링크를 넣어 열기 (https://…)' : 'https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=…'}
      className={problem !== null ? invalidFieldClass : fieldClass}
    />
  )
  const trouble = problem !== null && (
    <p id="link-problem" role="alert" className="mt-2 text-sm text-red-700">
      {problem}
    </p>
  )

  if (compact) {
    return (
      <form id="link-open" onSubmit={open} className="border-b border-stone-200 px-3 py-2">
        <div className="flex items-center gap-2">
          {linkInput}
          <button type="submit" disabled={!link.trim()} className={buttonClass.secondary}>
            열기
          </button>
        </div>
        {trouble}
      </form>
    )
  }

  return (
    <section className="rounded-lg border border-stone-200 bg-white p-5">
      <h2 className="font-semibold">링크로 바로 열기</h2>
      <p className="mt-1 mb-4 text-sm text-stone-600">
        지원할 공고나 지원서 화면의 링크를 직접 넣어 엽니다. 어느 사이트의 링크든 이 앱 안에서 열고, 지원서 칸이
        보이면 저장해 둔 인적사항이 알아서 채워집니다. {SOURCE_NAMES}가 아닌 사이트는 처음 열 때 브라우저가 자동입력을
        허용할지 한 번 묻습니다. 이 앱 안에 열리지 않는 사이트는 새 탭에서 열고, 그 탭에서 자동입력 확장 프로그램의
        아이콘을 누르면 채워집니다.
      </p>
      <form id="link-open" onSubmit={open}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <div>
            <label htmlFor="link-url" className="block text-sm font-medium">
              링크
            </label>
            <div className="mt-1">{linkInput}</div>
          </div>
          <div>
            <label htmlFor="link-name" className="block text-sm font-medium">
              이름 <span className="font-normal text-stone-500">(선택)</span>
            </label>
            <input
              id="link-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="예: 가상회사 인턴"
              className={`mt-1 ${fieldClass}`}
            />
          </div>
        </div>
        {trouble}
        <button type="submit" disabled={!link.trim()} className={`mt-4 ${buttonClass.primary}`}>
          열기
        </button>
      </form>
    </section>
  )
}
