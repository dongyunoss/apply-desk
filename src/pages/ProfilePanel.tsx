import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { buttonClass } from '../components/buttonClass.ts'
import { buildAutofillBookmarklet } from '../domain/autofillBookmarklet.ts'
import type { ProfileItem } from '../domain/profile.ts'

interface ProfilePanelProps {
  profile: ProfileItem[]
  /** 자동입력을 누를 수 없는 이유. 누를 수 있으면 null */
  blocked: string | null
  /** 자동입력을 누른 뒤 보여 줄 결과 */
  notice: string | null
  /** notice가 채웠다는 결과가 아니라 채우지 못했다는 안내이면 true */
  noticeIsWarning?: boolean
  onAutofill: () => void
  /** 자동입력 버튼 위에 보여 줄 것. 지원하기 화면의 "알아서 채우기" 스위치가 들어간다. */
  lead?: ReactNode
  /** 자동입력 버튼 아래에 더 보여 줄 것. 지원하기 화면의 확장 프로그램 안내가 들어간다. */
  children?: ReactNode
  /** 채용 사이트에서 쓰는 즐겨찾기 버튼 안내를 보여 줄지. 양식 파일 화면에서는 쓸 일이 없어 감춘다. */
  siteAutofill?: boolean
}

/**
 * 저장해 둔 인적사항을 불러와 보여 주고 자동입력 버튼을 두는 칸.
 * 자동입력이 무엇을 채우는지는 화면이 정한다. 지원서 채우기에서는 고른 공고의 양식을,
 * 지원하기에서는 채용 사이트 페이지를, 양식 파일에서는 올린 파일의 표를 채운다.
 * 인적사항은 보여 주기만 한다. 복사해서 붙여넣는 버튼은 두지 않는다. 채우는 일은 자동입력이 한다.
 */
export default function ProfilePanel({
  profile,
  blocked,
  notice,
  noticeIsWarning = false,
  onAutofill,
  lead,
  children,
  siteAutofill = true,
}: ProfilePanelProps) {
  const saved = profile.filter((item) => item.value.trim() !== '')

  return (
    <aside className="rounded-lg border border-stone-200 bg-white p-4 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">저장된 인적사항</h2>
        <Link to="/profile" className="text-sm font-medium underline">
          수정
        </Link>
      </div>

      {saved.length === 0 ? (
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          저장된 인적사항이 없습니다.{' '}
          <Link to="/profile" className="font-medium underline">
            내 정보에서 먼저 적어 주세요
          </Link>
        </p>
      ) : (
        <>
          <p className="mt-1 text-xs text-stone-500">이 브라우저에 저장해 둔 내 정보를 불러왔습니다.</p>
          <dl id="saved-profile" className="mt-3 divide-y divide-stone-100">
            {saved.map((item) => (
              <div key={item.id} className="py-2">
                <dt className="text-xs text-stone-500">{item.label}</dt>
                <dd className="line-clamp-2 text-sm break-words whitespace-pre-wrap">{item.value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}

      {lead}
      <button
        type="button"
        onClick={onAutofill}
        disabled={blocked !== null}
        className={`mt-4 w-full justify-center ${buttonClass.primary}`}
      >
        자동입력
      </button>
      {blocked && <p className="mt-2 text-xs text-stone-500">{blocked}</p>}
      {notice && (
        <p
          role="status"
          className={`mt-2 rounded-md px-3 py-2 text-sm ${noticeIsWarning ? 'bg-amber-50 text-amber-900' : 'bg-green-50 text-green-800'}`}
        >
          {notice}
        </p>
      )}
      {children}

      {siteAutofill && saved.length > 0 && <SiteAutofill profile={profile} />}
    </aside>
  )
}

/** 채용 사이트의 지원서 화면에서 누르는 즐겨찾기 버튼(북마클릿)을 나눠 주는 칸. */
function SiteAutofill({ profile }: { profile: ProfileItem[] }) {
  const bookmarklet = buildAutofillBookmarklet(profile)

  return (
    <details className="mt-4 border-t border-stone-200 pt-3 text-sm">
      <summary className="cursor-pointer font-medium">채용 사이트에서 바로 채우기</summary>
      <p className="mt-2 text-stone-600">
        자동입력 확장 프로그램을 설치하지 않았을 때는 즐겨찾기 버튼으로 채웁니다. 확장 프로그램을 설치했다면
        지원서가 열린 탭에서 그 아이콘을 누르는 쪽이 간편합니다. 이 앱 안에 열어 둔 페이지에는 듣지 않습니다.
      </p>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-stone-600">
        <li>아래 자동입력 버튼을 브라우저의 즐겨찾기 막대로 끌어다 놓습니다.</li>
        <li>채용 사이트의 지원서 화면을 새 탭으로 엽니다. 지원하기 화면에서는 새 탭에서 열기를 누릅니다.</li>
        <li>즐겨찾기 막대의 자동입력을 누르면 이름이 같은 빈 칸에 내 정보가 채워집니다.</li>
      </ol>
      <a
        // React는 javascript: 주소를 href로 받지 않으므로 직접 넣는다. 주소는 이 앱이 만든 것뿐이다.
        ref={(node) => {
          node?.setAttribute('href', bookmarklet)
        }}
        // 이 화면에서 누르면 이 앱의 칸을 채우려 들므로 막는다. 끌어다 놓는 용도다.
        onClick={(event) => event.preventDefault()}
        id="autofill-bookmarklet"
        title="즐겨찾기 막대로 끌어다 놓으세요"
        className="mt-3 inline-flex cursor-grab items-center rounded-md border border-dashed border-stone-400 bg-stone-50 px-3 py-1.5 font-medium text-stone-900"
      >
        자동입력
      </a>
      <p className="mt-3 text-xs text-stone-500">
        버튼 안에 지금 저장된 인적사항이 들어갑니다. 내 정보를 고치면 다시 끌어다 놓아야 합니다. 이미
        내용이 있는 칸은 건드리지 않고 제출도 하지 않으니, 채워진 내용을 확인한 뒤 직접 제출하세요.
        칸 이름을 알아볼 수 없는 양식에서는 채워지지 않을 수 있습니다. 여럿이 쓰는 기기에서는 쓰고 나서
        즐겨찾기를 지우세요.
      </p>
    </details>
  )
}
