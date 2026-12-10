import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { buttonClass } from '../components/buttonClass.ts'
import DeadlineBadge from '../components/DeadlineBadge.tsx'
import Page, { EmptyState } from '../components/Page.tsx'
import { db, loadProfile } from '../db.ts'
import { daysUntil } from '../domain/deadline.ts'
import { canEmbed, SOURCE_NAMES, sourceName } from '../domain/sources.ts'
import { answersPath } from '../paths.ts'
import ProfilePanel from './ProfilePanel.tsx'

/**
 * 안에 넣은 채용 사이트 페이지에 허락하는 일.
 * 그 사이트의 스크립트, 로그인(자기 쿠키), 양식 제출, 새 창, 알림창, 첨부 파일 내려받기는 되고,
 * 이 앱의 화면을 다른 주소로 바꾸는 것(allow-top-navigation)은 뺐다.
 */
const FRAME_ALLOWS =
  'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads'

/**
 * 앱 안에 넣은 채용 사이트의 칸을 자동입력이 채우지 못하는 이유.
 * 브라우저는 한 사이트의 페이지가 다른 사이트의 페이지를 읽거나 고치지 못하게 막는다(동일 출처 정책).
 */
const NO_AUTOFILL =
  '왼쪽에 열린 채용 사이트의 칸은 이 앱이 채울 수 없습니다. 브라우저가 한 사이트의 페이지가 다른 사이트의 페이지를 읽거나 고치는 것을 막기 때문입니다. 항목 옆의 복사를 눌러 붙여넣거나, 아래의 "채용 사이트에서 바로 채우기"를 쓰세요.'

/**
 * 지원하기 화면. 왼쪽에 공고가 올라온 채용 사이트의 페이지를 앱 안에서 열고, 오른쪽에 저장된 인적사항을 둔다.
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

  // 주소를 같이 돌려받아, 공고가 바뀐 직후 앞 공고의 페이지가 잠깐 보이지 않게 한다.
  const data = useLiveQuery(
    async () => ({
      url,
      posting: url === null ? undefined : await db.postings.get(url),
      profile: await loadProfile(),
    }),
    [url],
  )

  if (data === undefined || data.url !== url) return null
  const { posting, profile } = data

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

  return (
    <Page
      title="지원하기"
      description="왼쪽에서 채용 사이트의 공고 페이지를 보고, 오른쪽의 저장된 인적사항을 복사해 지원서에 씁니다."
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

        <ProfilePanel profile={profile} blocked={NO_AUTOFILL} notice={null} onAutofill={() => {}} />
      </div>
    </Page>
  )
}
