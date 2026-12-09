import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { buttonClass } from '../components/buttonClass.ts'
import CopyButton from '../components/CopyButton.tsx'
import { codeFieldClass, fieldClass } from '../components/fieldClass.ts'
import ImportOutcome, { type Outcome } from '../components/ImportOutcome.tsx'
import Page from '../components/Page.tsx'
import { savePostings } from '../db.ts'
import { buildAgentPrompt } from '../domain/agentPrompt.ts'
import { buildExamplePostings } from '../domain/examplePostings.ts'
import { parsePostingsText } from '../domain/importPostings.ts'
import AutoSearch from './AutoSearch.tsx'

export default function ImportPage() {
  const [conditions, setConditions] = useState('')
  const [pasted, setPasted] = useState('')
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  const prompt = buildAgentPrompt(conditions)

  const fillExamples = () => {
    setPasted(JSON.stringify(buildExamplePostings(new Date()), null, 2))
    setOutcome(null)
  }

  const importPasted = async () => {
    const { postings, errors } = parsePostingsText(pasted)
    const saved = await savePostings(postings)
    setOutcome({ ...saved, errors })
    if (errors.length === 0) setPasted('')
  }

  return (
    <Page
      title="공고 가져오기"
      description="분야를 적어 자동으로 찾거나, AI 브라우저가 찾은 공고를 붙여넣어 저장합니다."
      action={
        <Link to="/" className={buttonClass.secondary}>
          목록으로
        </Link>
      }
    >
      <div className="space-y-8">
        <AutoSearch />

        <p className="text-sm text-stone-600">
          API 키가 없으면 아래 순서대로 AI 브라우저에 찾기를 시키고 결과를 붙여넣습니다.
        </p>

        <Step number={1} title="AI 브라우저에 공고 찾기를 시킵니다">
          <label htmlFor="conditions" className="block text-sm font-medium">
            찾을 조건
          </label>
          <input
            id="conditions"
            value={conditions}
            onChange={(e) => setConditions(e.target.value)}
            placeholder="예: 프론트엔드 개발 인턴, 서울, 2027년 상반기"
            className={`mt-1 ${fieldClass}`}
          />
          <pre className="mt-3 max-h-56 overflow-auto rounded-md border border-stone-200 bg-stone-100 p-3 text-xs whitespace-pre-wrap text-stone-700">
            {prompt}
          </pre>
          <CopyButton text={prompt} label="프롬프트 복사" variant="primary" className="mt-3" />
        </Step>

        <Step number={2} title="받은 결과를 붙여넣습니다">
          <label htmlFor="pasted" className="block text-sm font-medium">
            에이전트가 준 결과
          </label>
          <textarea
            id="pasted"
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            rows={8}
            placeholder="에이전트가 출력한 JSON을 그대로 붙여넣습니다."
            className={`mt-1 ${codeFieldClass}`}
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={importPasted}
              disabled={!pasted.trim()}
              className={buttonClass.primary}
            >
              가져오기
            </button>
            <button type="button" onClick={fillExamples} className={buttonClass.secondary}>
              예시 공고 넣기
            </button>
          </div>
          <p className="mt-2 text-xs text-stone-500">
            AI 브라우저가 없으면 예시 공고 넣기로 가상의 공고 5개를 채운 뒤 가져오기를 눌러 써 볼 수
            있습니다.
          </p>
          {outcome && <ImportOutcome outcome={outcome} />}
        </Step>
      </div>
    </Page>
  )
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-stone-200 bg-white p-5">
      <h2 className="mb-4 font-semibold">
        {number}. {title}
      </h2>
      {children}
    </section>
  )
}
