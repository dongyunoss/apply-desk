import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { buttonClass } from '../components/buttonClass.ts'
import Page from '../components/Page.tsx'
import { savePostings } from '../db.ts'
import { buildAgentPrompt } from '../domain/agentPrompt.ts'
import { parsePostingsText } from '../domain/importPostings.ts'

interface Outcome {
  added: number
  updated: number
  errors: string[]
}

export default function ImportPage() {
  const [conditions, setConditions] = useState('')
  const [copied, setCopied] = useState(false)
  const [pasted, setPasted] = useState('')
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  const prompt = buildAgentPrompt(conditions)

  const copyPrompt = async () => {
    await navigator.clipboard.writeText(prompt)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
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
      description="AI 브라우저가 찾은 공고를 붙여넣어 저장합니다."
      action={
        <Link to="/" className={buttonClass.secondary}>
          목록으로
        </Link>
      }
    >
      <div className="space-y-8">
        <Step number={1} title="AI 브라우저에 공고 찾기를 시킵니다">
          <label htmlFor="conditions" className="block text-sm font-medium">
            찾을 조건
          </label>
          <input
            id="conditions"
            value={conditions}
            onChange={(e) => setConditions(e.target.value)}
            placeholder="예: 프론트엔드 개발 인턴, 서울, 2027년 상반기"
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm"
          />
          <pre className="mt-3 max-h-56 overflow-auto rounded-md border border-stone-200 bg-stone-100 p-3 text-xs whitespace-pre-wrap text-stone-700">
            {prompt}
          </pre>
          <button type="button" onClick={copyPrompt} className={`mt-3 ${buttonClass.primary}`}>
            {copied ? '복사했습니다' : '프롬프트 복사'}
          </button>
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
            className="mt-1 w-full rounded-md border border-stone-300 bg-white px-3 py-2 font-mono text-xs"
          />
          <button
            type="button"
            onClick={importPasted}
            disabled={!pasted.trim()}
            className={`mt-3 ${buttonClass.primary}`}
          >
            가져오기
          </button>
          {outcome && <OutcomeMessage outcome={outcome} />}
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

function OutcomeMessage({ outcome }: { outcome: Outcome }) {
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
