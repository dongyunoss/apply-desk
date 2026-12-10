import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { PROFILE_PATH } from '../paths.ts'
import { buttonClass } from '../components/buttonClass.ts'
import type { ProfileItem } from '../profile/profile.ts'

interface ProfilePanelProps {
  profile: ProfileItem[]
  /** 자동입력을 누를 수 없는 이유. 누를 수 있으면 null */
  blocked: string | null
  /** 자동입력을 누른 뒤 보여 줄 결과 */
  notice: string | null
  /** notice가 채웠다는 결과가 아니라 채우지 못했다는 안내이면 true */
  noticeIsWarning?: boolean
  onAutofill: () => void
  /** 자동입력 버튼 아래에 더 보여 줄 것. AI로 채우기 칸이 들어간다. */
  children?: ReactNode
}

/**
 * 저장해 둔 인적사항을 불러와 보여 주고 자동입력 버튼을 두는 칸.
 * 자동입력을 누르면 올린 양식 파일의 빈 칸을 채운다.
 * 인적사항은 보여 주기만 한다. 복사해서 붙여넣는 버튼은 두지 않는다. 채우는 일은 자동입력이 한다.
 */
export default function ProfilePanel({
  profile,
  blocked,
  notice,
  noticeIsWarning = false,
  onAutofill,
  children,
}: ProfilePanelProps) {
  const saved = profile.filter((item) => item.value.trim() !== '')

  return (
    <aside className="rounded-lg border border-stone-200 bg-white p-4 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">저장된 인적사항</h2>
        <Link to={PROFILE_PATH} className="text-sm font-medium underline">
          수정
        </Link>
      </div>

      {saved.length === 0 ? (
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          저장된 인적사항이 없습니다.{' '}
          <Link to={PROFILE_PATH} className="font-medium underline">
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
    </aside>
  )
}
