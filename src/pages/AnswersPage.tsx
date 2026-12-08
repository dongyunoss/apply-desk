import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { buttonClass } from '../components/buttonClass.ts'
import CopyButton from '../components/CopyButton.tsx'
import DeadlineBadge from '../components/DeadlineBadge.tsx'
import { fieldClass, invalidFieldClass } from '../components/fieldClass.ts'
import Page, { EmptyState } from '../components/Page.tsx'
import { db, loadOverrides, loadProfile, setOverride, type SavedPosting } from '../db.ts'
import { countChars, resolveAnswer, type ResolvedAnswer } from '../domain/answers.ts'
import { daysUntil } from '../domain/deadline.ts'
import type { FormField } from '../domain/posting.ts'
import type { ProfileItem } from '../domain/profile.ts'

const backToList = (
  <Link to="/" className={buttonClass.secondary}>
    목록으로
  </Link>
)

export default function AnswersPage() {
  const [params] = useSearchParams()
  const url = params.get('url') ?? ''

  // 읽는 중(undefined)과 없는 공고(posting이 undefined)를 구분하려고 객체로 감싼다.
  const data = useLiveQuery(
    async () => ({
      posting: await db.postings.get(url),
      profile: await loadProfile(),
      overrides: await loadOverrides(url),
    }),
    [url],
  )

  if (data === undefined) return null

  const { posting, profile, overrides } = data

  if (posting === undefined) {
    return (
      <Page title="답안" description="공고를 찾을 수 없습니다." action={backToList}>
        <EmptyState>
          <p>삭제한 공고이거나 주소가 잘못되었습니다.</p>
          <Link to="/" className="mt-2 inline-block font-medium text-stone-900 underline">
            공고 목록으로 돌아가기
          </Link>
        </EmptyState>
      </Page>
    )
  }

  return (
    <Page title="답안" description={`${posting.company} · ${posting.title}`} action={backToList}>
      <PostingSummary posting={posting} />
      {posting.fields.length === 0 ? (
        <EmptyState>이 공고는 양식 항목 정보가 없습니다.</EmptyState>
      ) : (
        // 공고가 바뀌면 고치던 내용을 새로 읽도록 key를 준다.
        <AnswerSheet key={posting.url} posting={posting} profile={profile} initialOverrides={overrides} />
      )}
    </Page>
  )
}

function PostingSummary({ posting }: { posting: SavedPosting }) {
  const [today] = useState(() => new Date())
  const daysLeft = posting.deadline === null ? null : daysUntil(posting.deadline, today)

  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 text-sm text-stone-600">
      <DeadlineBadge daysLeft={daysLeft} />
      <span>{posting.deadline === null ? '마감일 없음' : `${posting.deadline} 마감`}</span>
      <a href={posting.url} target="_blank" rel="noreferrer" className="font-medium text-stone-900 underline">
        원문 보기
      </a>
    </div>
  )
}

interface AnswerSheetProps {
  posting: SavedPosting
  profile: ProfileItem[]
  initialOverrides: Record<string, string>
}

function AnswerSheet({ posting, profile, initialOverrides }: AnswerSheetProps) {
  // 입력하는 동안 화면이 저장을 기다리지 않도록, 고친 내용은 화면에서 먼저 바꾸고 바로 저장한다.
  const [overrides, setOverrides] = useState(initialOverrides)

  const change = (label: string, override: string | undefined) => {
    setOverrides((current) => {
      const next = { ...current }
      if (override === undefined) delete next[label]
      else next[label] = override
      return next
    })
    void setOverride(posting.url, label, override)
  }

  return (
    <>
      <p className="mb-4 text-sm text-stone-600">
        내 정보에서 이름이 같은 항목의 내용을 채웠습니다. 여기서 고친 내용은 이 공고에만 저장되고
        내 정보는 바뀌지 않습니다.
      </p>
      <ul className="space-y-4">
        {posting.fields.map((field, index) => {
          const profileValue = resolveAnswer(field.label, profile, {}).value
          return (
            <AnswerField
              key={index}
              id={`answer-${index}`}
              field={field}
              answer={resolveAnswer(field.label, profile, overrides)}
              // 내 정보와 같은 내용이면 고친 것으로 치지 않는다.
              onChange={(value) => change(field.label, value === profileValue ? undefined : value)}
              onReset={() => change(field.label, undefined)}
            />
          )
        })}
      </ul>
    </>
  )
}

interface AnswerFieldProps {
  id: string
  field: FormField
  answer: ResolvedAnswer
  onChange: (value: string) => void
  onReset: () => void
}

function AnswerField({ id, field, answer, onChange, onReset }: AnswerFieldProps) {
  const { value, source, profileItem } = answer
  const count = countChars(value)
  const over = field.maxLength != null && count > field.maxLength

  return (
    <li className="rounded-lg border border-stone-200 bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <label htmlFor={id} className="font-medium">
          {field.label}
        </label>
        <span className="text-xs text-stone-500">
          {field.type === 'long' ? '서술형' : '한 줄'}
          {field.maxLength != null && ` · 최대 ${field.maxLength}자`}
        </span>
      </div>

      {field.type === 'long' ? (
        <textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={6}
          className={`mt-2 ${over ? invalidFieldClass : fieldClass}`}
        />
      ) : (
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`mt-2 ${over ? invalidFieldClass : fieldClass}`}
        />
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs">
          {field.maxLength != null && (
            <span className={over ? 'font-semibold text-red-700' : 'text-stone-500'}>
              {count} / {field.maxLength}자{over && ` (${count - field.maxLength}자 초과)`}
            </span>
          )}
          {source === 'override' && (
            <span className="text-stone-500">
              {field.maxLength != null && ' · '}이 공고용으로 고침{' '}
              <button type="button" onClick={onReset} className="font-medium text-stone-900 underline">
                내 정보 내용으로 되돌리기
              </button>
            </span>
          )}
        </div>
        <CopyButton text={value} disabled={value === ''} />
      </div>

      {source === 'empty' && (
        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {profileItem
            ? `내 정보의 '${profileItem.label}' 항목이 비어 있습니다. `
            : `내 정보에 '${field.label}' 항목이 없습니다. `}
          <Link to="/profile" className="font-medium underline">
            내 정보로 가기
          </Link>
        </p>
      )}
    </li>
  )
}
