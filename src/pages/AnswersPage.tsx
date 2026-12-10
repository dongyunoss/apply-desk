import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { buttonClass } from '../components/buttonClass.ts'
import ImportOutcome, { type Outcome } from '../components/ImportOutcome.tsx'
import Page, { EmptyState } from '../components/Page.tsx'
import {
  db,
  loadAnswers,
  loadProfile,
  markAutofilled,
  setOverride,
  type PostingAnswers,
  type SavedPosting,
} from '../db.ts'
import { describeAutofill } from '../domain/answers.ts'
import type { ProfileItem } from '../domain/profile.ts'
import AnswerSheet from './AnswerSheet.tsx'
import PostingPicker from './PostingPicker.tsx'
import ProfilePanel from './ProfilePanel.tsx'

/** 자동으로 찾기가 끝나고 이 화면으로 넘어올 때 같이 넘기는 내용 */
export interface SearchArrival {
  outcome: Outcome
  /** 방금 찾아 저장한 공고의 주소 */
  found: string[]
}

/**
 * 지원서 채우기 화면. 왼쪽에서 공고를 고르고, 오른쪽에 불러온 인적사항을 자동입력으로 양식에 채운다.
 * 화면이 좁으면 공고 선택, 인적사항, 양식 순으로 위에서 아래로 놓인다.
 */
export default function AnswersPage() {
  const [params, setParams] = useSearchParams()
  const url = params.get('url')
  const location = useLocation()
  // 공고를 골라 주소가 바뀌어도 찾기 결과는 이 화면에 있는 동안 계속 보여 준다.
  const [arrival] = useState(() => readArrival(location.state))
  const [today] = useState(() => new Date())

  // 고른 공고와 그 답안을 한 번에 읽는다. 주소를 같이 돌려받아, 공고를 바꾼 직후 앞 공고의 답안이 섞이지 않게 한다.
  const data = useLiveQuery(
    async () => ({
      url,
      postings: await db.postings.toArray(),
      profile: await loadProfile(),
      answers: url === null ? null : await loadAnswers(url),
    }),
    [url],
  )

  if (data === undefined) return null

  const { postings, profile } = data
  const loaded = data.url === url
  const posting = loaded ? postings.find((candidate) => candidate.url === url) : undefined

  return (
    <Page
      title="지원서 채우기"
      description="공고를 고르고 자동입력을 누르면 저장된 인적사항이 지원서 양식에 채워집니다."
      action={
        <Link to="/" className={buttonClass.secondary}>
          목록으로
        </Link>
      }
    >
      {arrival && (
        <div className="-mt-4 mb-6">
          <ImportOutcome outcome={arrival.outcome} />
        </div>
      )}
      {/* 좁은 화면의 한 칸짜리 배치도 칸 너비를 화면에 맞춘다. 그러지 않으면 긴 공고 제목이 칸을 화면 밖으로 밀어낸다. */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="lg:col-start-1">
          <PostingPicker
            postings={postings}
            selectedUrl={url}
            foundUrls={arrival?.found ?? []}
            today={today}
            onSelect={(next) => setParams({ url: next })}
          />
        </div>
        {posting && data.answers ? (
          // 공고가 바뀌면 고치던 내용을 새로 읽도록 key를 준다.
          <Filling key={posting.url} posting={posting} profile={profile} initial={data.answers} today={today} />
        ) : (
          <>
            <ProfilePanel
              profile={profile}
              blocked="공고를 고르면 누를 수 있습니다."
              notice={null}
              onAutofill={() => {}}
            />
            <div className="lg:col-start-1">
              {!loaded || postings.length === 0 ? null : url === null ? (
                <EmptyState>위에서 공고를 고르면 지원서 양식이 여기에 나옵니다.</EmptyState>
              ) : (
                <EmptyState>
                  <p>공고를 찾을 수 없습니다. 삭제한 공고이거나 주소가 잘못되었습니다.</p>
                  <Link to="/" className="mt-2 inline-block font-medium text-stone-900 underline">
                    공고 목록으로 돌아가기
                  </Link>
                </EmptyState>
              )}
            </div>
          </>
        )}
      </div>
    </Page>
  )
}

/** 주소 기록에 남은 내용이 찾기 결과가 맞을 때만 쓴다. */
function readArrival(state: unknown): SearchArrival | null {
  if (typeof state !== 'object' || state === null) return null
  const { outcome, found } = state as Partial<SearchArrival>
  if (typeof outcome?.added !== 'number' || typeof outcome.updated !== 'number') return null
  if (!Array.isArray(outcome.errors) || !Array.isArray(found)) return null
  if (outcome.notes !== undefined && !Array.isArray(outcome.notes)) return null
  return { outcome, found }
}

interface FillingProps {
  posting: SavedPosting
  profile: ProfileItem[]
  initial: PostingAnswers
  today: Date
}

/** 고른 공고 하나의 인적사항 칸과 양식. 자동입력 여부와 고친 내용을 함께 쥐고 있다. */
function Filling({ posting, profile, initial, today }: FillingProps) {
  // 입력하는 동안 화면이 저장을 기다리지 않도록, 바뀐 내용은 화면에서 먼저 바꾸고 바로 저장한다.
  const [overrides, setOverrides] = useState(initial.overrides)
  const [autofilled, setAutofilled] = useState(initial.autofilled)
  const [notice, setNotice] = useState<string | null>(null)

  const change = (label: string, override: string | undefined) => {
    setOverrides((current) => {
      const next = { ...current }
      if (override === undefined) delete next[label]
      else next[label] = override
      return next
    })
    void setOverride(posting.url, label, override)
  }

  const autofill = () => {
    setAutofilled(true)
    void markAutofilled(posting.url)
    setNotice(
      describeAutofill(
        posting.fields.map((field) => field.label),
        profile,
        overrides,
      ),
    )
  }

  return (
    <>
      <ProfilePanel
        profile={profile}
        blocked={posting.fields.length === 0 ? '이 공고는 양식 항목 정보가 없어 채울 칸이 없습니다.' : null}
        notice={notice}
        onAutofill={autofill}
      />
      <div className="lg:col-start-1">
        <AnswerSheet
          posting={posting}
          profile={profile}
          overrides={overrides}
          autofilled={autofilled}
          today={today}
          onChange={change}
        />
      </div>
    </>
  )
}
