import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router'
import ApplyLink from '../components/ApplyLink.tsx'
import { buttonClass } from '../components/buttonClass.ts'
import DeadlineBadge from '../components/DeadlineBadge.tsx'
import Page, { EmptyState } from '../components/Page.tsx'
import { db, deletePosting, type SavedPosting } from '../db.ts'
import { daysUntil, isClosed, sortByDeadline } from '../domain/deadline.ts'
import { sourceName } from '../domain/sources.ts'
import { answersPath } from '../paths.ts'
import LinkOpen from './LinkOpen.tsx'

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
      <div className="space-y-6">
        <LinkOpen />
        {postings === undefined ? null : postings.length === 0 ? (
          <EmptyState>
            아직 저장된 공고가 없습니다. 공고 가져오기에서 예시 공고로 써 볼 수 있습니다.
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {sortByDeadline(postings, today).map((posting) => (
              <PostingItem key={posting.url} posting={posting} today={today} />
            ))}
          </ul>
        )}
      </div>
    </Page>
  )
}

function PostingItem({ posting, today }: { posting: SavedPosting; today: Date }) {
  const daysLeft = posting.deadline === null ? null : daysUntil(posting.deadline, today)
  const closed = isClosed(posting.deadline, today)
  const source = sourceName(posting.url)

  const remove = () => {
    if (window.confirm(`${posting.company} 공고를 삭제할까요? 이 공고에 채운 내용도 같이 지워집니다.`)) {
      void deletePosting(posting.url)
    }
  }

  return (
    <li
      className={`flex flex-wrap items-start gap-x-4 gap-y-3 rounded-lg border border-stone-200 bg-white p-4 ${closed ? 'opacity-60' : ''}`}
    >
      <DeadlineBadge daysLeft={daysLeft} />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-stone-600">{posting.company}</p>
        <p className="font-medium">{posting.title}</p>
        <p className="mt-1 text-sm text-stone-500">
          {posting.deadline === null ? '마감일 없음' : `${posting.deadline} 마감`}
          {posting.fields.length > 0 && ` · 양식 ${posting.fields.length}항목`}
          {source && source !== posting.company && ` · ${source}`}
        </p>
      </div>
      <div className="flex w-full justify-end gap-2 sm:w-auto">
        <Link to={answersPath(posting.url)} className={buttonClass.secondary}>
          지원서 채우기
        </Link>
        <ApplyLink posting={posting} today={today} />
        <button type="button" onClick={remove} className={buttonClass.secondary}>
          삭제
        </button>
      </div>
    </li>
  )
}
