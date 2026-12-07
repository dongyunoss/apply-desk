import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router'
import { buttonClass } from '../components/buttonClass.ts'
import Page, { EmptyState } from '../components/Page.tsx'
import { db, deletePosting, type SavedPosting } from '../db.ts'
import { daysUntil, sortByDeadline } from '../domain/deadline.ts'

export default function PostingsPage() {
  const postings = useLiveQuery(() => db.postings.toArray())
  const [today] = useState(() => new Date())

  return (
    <Page
      title="공고"
      description="수집한 인턴 공고를 마감일 순으로 모아 봅니다."
      action={
        <Link to="/import" className={buttonClass.primary}>
          공고 가져오기
        </Link>
      }
    >
      {postings === undefined ? null : postings.length === 0 ? (
        <EmptyState>아직 저장된 공고가 없습니다.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {sortByDeadline(postings, today).map((posting) => (
            <PostingItem key={posting.url} posting={posting} today={today} />
          ))}
        </ul>
      )}
    </Page>
  )
}

function PostingItem({ posting, today }: { posting: SavedPosting; today: Date }) {
  const daysLeft = posting.deadline === null ? null : daysUntil(posting.deadline, today)
  const closed = daysLeft !== null && daysLeft < 0

  const remove = () => {
    if (window.confirm(`${posting.company} 공고를 삭제할까요?`)) void deletePosting(posting.url)
  }

  return (
    <li
      className={`flex items-start gap-4 rounded-lg border border-stone-200 bg-white p-4 ${closed ? 'opacity-60' : ''}`}
    >
      <DeadlineBadge daysLeft={daysLeft} />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-stone-600">{posting.company}</p>
        <p className="font-medium">{posting.title}</p>
        <p className="mt-1 text-sm text-stone-500">
          {posting.deadline === null ? '마감일 없음' : `${posting.deadline} 마감`}
          {posting.fields.length > 0 && ` · 양식 ${posting.fields.length}항목`}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row">
        <a href={posting.url} target="_blank" rel="noreferrer" className={buttonClass.secondary}>
          원문
        </a>
        <button type="button" onClick={remove} className={buttonClass.secondary}>
          삭제
        </button>
      </div>
    </li>
  )
}

function DeadlineBadge({ daysLeft }: { daysLeft: number | null }) {
  const [label, color] =
    daysLeft === null
      ? ['상시', 'bg-stone-100 text-stone-600']
      : daysLeft < 0
        ? ['마감', 'bg-stone-100 text-stone-500']
        : daysLeft <= 3
          ? [daysLeft === 0 ? 'D-DAY' : `D-${daysLeft}`, 'bg-red-100 text-red-700']
          : [`D-${daysLeft}`, 'bg-stone-900 text-white']

  return (
    <span className={`w-14 shrink-0 rounded-md py-1 text-center text-xs font-semibold ${color}`}>
      {label}
    </span>
  )
}
