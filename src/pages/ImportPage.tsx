import { useState } from 'react'
import { Link } from 'react-router'
import { buttonClass } from '../components/buttonClass.ts'
import ImportOutcome, { type Outcome } from '../components/ImportOutcome.tsx'
import Page from '../components/Page.tsx'
import { savePostings } from '../db.ts'
import { buildExamplePostings } from '../domain/examplePostings.ts'
import AutoSearch from './AutoSearch.tsx'

export default function ImportPage() {
  return (
    <Page
      title="공고 가져오기"
      description="분야를 적으면 Claude가 사람인, 잡코리아, 링커리어에서 인턴 공고를 찾아 저장합니다."
      action={
        <Link to="/" className={buttonClass.secondary}>
          목록으로
        </Link>
      }
    >
      <div className="space-y-8">
        <AutoSearch />
        <Examples />
      </div>
    </Page>
  )
}

/** API 키가 없는 사람도 앱을 써 볼 수 있게 가상의 공고를 넣어 주는 칸. */
function Examples() {
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  const addExamples = async () => {
    const saved = await savePostings(buildExamplePostings(new Date()))
    setOutcome({ ...saved, errors: [] })
  }

  return (
    <section className="rounded-lg border border-stone-200 bg-white p-5">
      <h2 className="font-semibold">예시 공고로 써 보기</h2>
      <p className="mt-1 mb-4 text-sm text-stone-600">
        API 키가 없으면 가상의 공고 5개를 넣어 목록과 지원서 채우기 화면을 써 볼 수 있습니다.
      </p>
      <button type="button" onClick={addExamples} className={buttonClass.secondary}>
        예시 공고 넣기
      </button>
      {outcome && <ImportOutcome outcome={outcome} />}
    </section>
  )
}
