import { Link } from 'react-router'

/** 공고를 가져온 결과. 새로 저장한 개수, 갱신한 개수, 저장하지 못한 이유. */
export interface Outcome {
  added: number
  updated: number
  errors: string[]
}

export default function ImportOutcome({ outcome }: { outcome: Outcome }) {
  const { added, updated, errors } = outcome
  const saved = added + updated

  return (
    <div role="status" className="mt-4 space-y-2 text-sm">
      {saved > 0 && (
        <p className="rounded-md bg-green-50 px-3 py-2 text-green-800">
          공고 {added}개를 새로 저장하고 {updated}개를 갱신했습니다.{' '}
          <Link to="/" className="font-medium underline">
            목록 보기
          </Link>
        </p>
      )}
      {errors.length > 0 && (
        <div className="rounded-md bg-red-50 px-3 py-2 text-red-800">
          <p className="font-medium">
            {saved > 0 ? '일부 공고는 저장하지 못했습니다.' : '저장한 공고가 없습니다.'}
          </p>
          <ul className="mt-1 list-disc pl-5">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      )}
      {saved === 0 && errors.length === 0 && (
        <p className="rounded-md bg-stone-100 px-3 py-2 text-stone-700">결과에 공고가 없습니다.</p>
      )}
    </div>
  )
}
