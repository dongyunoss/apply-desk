import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import ApiKeyBox from '../components/ApiKeyBox.tsx'
import { buttonClass } from '../components/buttonClass.ts'
import Page, { EmptyState } from '../components/Page.tsx'
import { addFormFile, db, deleteFormFile, loadApiKey, loadFormFileBytes, loadProfile, saveFormEdits, type FormFileRecord } from '../db.ts'
import { agentItems, buildAutofillEntries } from './profileEntries.ts'
import { cellNames, fillDoc, fillDocNotice, type DocBlock, type DocEdits, type DocPara, type DocTable, type FillResult } from './formDoc.ts'
import { applyPicks, applyTexts, docText, outlineDoc, OutlineError, plannedCells, plannedTexts, AI_LABEL, type DocOutline, type DocPick } from './formDocAi.ts'
import { convertOldWord, filledName, FORM_FILE_ACCEPT, formFileType, MAX_FORM_FILE_BYTES, openFormFile, type FormFile } from './formFile.ts'
import type { ProfileItem } from '../profile/profile.ts'
import { referenceEntries, referenceNotice, type ReferenceSource } from './referenceFill.ts'
import { FormFileError } from './zipFile.ts'
import { FormFileAgentError, pickBlanks, writeBlanks } from './formFileAgent.ts'
import { FORM_FILES_PATH, formFilePath, PROFILE_PATH } from '../paths.ts'
import ProfilePanel from './ProfilePanel.tsx'

/** 앱에 들어 있는 예시 양식. 내용은 모두 가상의 것이다. */
const SAMPLES = [
  { file: 'samples/sample-form.docx', name: '입사지원서-예시.docx', label: 'Word 예시 (docx)' },
  { file: 'samples/sample-form.hwpx', name: '입사지원서-예시.hwpx', label: '한글 예시 (hwpx)' },
]

const problemOf = (error: unknown) =>
  error instanceof FormFileError ? error.message : '양식 파일을 읽다가 문제가 생겼습니다. 다른 파일로 다시 해 보세요.'

/**
 * 이 앱의 메인 화면. 내려받아 적어 내는 입사지원서 양식(docx, hwpx, doc)을 올리면, 화면에서 보면서 고치고
 * 저장된 인적사항을 표의 빈 칸에 채운 뒤 다시 내려받는다.
 *
 * 올린 파일과 고친 내용은 이 브라우저(IndexedDB)에만 둔다. Claude API 키를 넣어 두고 AI로 채울 때만,
 * 양식의 글과 빈 칸의 자리가 Claude로 간다. “Claude 앱처럼 채우기”를 켜 두면 내 정보의 내용과 참고 파일의 글도 간다.
 */
export default function FormFilePage() {
  const [params] = useSearchParams()
  const id = params.get('id')
  const data = useLiveQuery(async () => ({ files: await db.files.toArray(), profile: await loadProfile() }), [])

  if (data === undefined) return null
  const record = id === null ? undefined : data.files.find((file) => String(file.id) === id)

  if (id !== null) {
    return (
      <Page
        title="입사지원서 양식 채우기"
        description="칸을 눌러 직접 고치거나, 자동입력으로 저장된 인적사항을 표의 빈 칸에 채운 뒤 내려받습니다."
        action={
          <Link to={FORM_FILES_PATH} className={buttonClass.secondary}>
            다른 파일
          </Link>
        }
      >
        {record === undefined ? (
          <EmptyState>
            <p>양식 파일을 찾을 수 없습니다. 지운 파일이거나 주소가 잘못되었습니다.</p>
            <Link to={FORM_FILES_PATH} className="mt-2 inline-block font-medium text-stone-900 underline">
              양식 파일 목록으로 돌아가기
            </Link>
          </EmptyState>
        ) : (
          // 파일이 바뀌면 고치던 내용을 새로 읽도록 key를 준다.
          <Editor key={record.id} record={record} profile={data.profile} />
        )}
      </Page>
    )
  }

  return (
    <Page
      title="입사지원서 양식 채우기"
      description="내려받아 적어 내는 입사지원서 양식(docx, hwpx, doc)을 올리면, 내 정보로 빈 칸을 자동으로 채워 다시 내려받을 수 있습니다."
    >
      <div className="space-y-6">
        {!data.profile.some((item) => item.value.trim() !== '') && (
          <p id="profile-first" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            채울 내용이 아직 없습니다.{' '}
            <Link to={PROFILE_PATH} className="font-medium underline">
              내 정보에서 먼저 적어 주세요
            </Link>
          </p>
        )}
        <Upload profile={data.profile} />
        <FileList files={data.files} />
      </div>
    </Page>
  )
}

/** 양식 파일을 올리는 칸. 올리면 바로 내 정보를 채우고 편집 화면으로 넘어간다. */
function Upload({ profile }: { profile: ProfileItem[] }) {
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const navigate = useNavigate()

  const take = async (given: string, uploaded: Uint8Array<ArrayBuffer>) => {
    // 옛 Word 파일(.doc)은 docx로 바꿔서 넣어 둔다. 그 뒤로는 docx와 똑같이 다룬다.
    const converted = convertOldWord(given, uploaded)
    const { name, bytes } = converted ?? { name: given, bytes: uploaded }
    const file = await openFormFile(name, bytes)
    const { edits, filled } = fillDoc(file.blocks, buildAutofillEntries(profile), {})
    const id = await addFormFile(
      { name, kind: file.kind, size: bytes.length, edits, filled, ...(converted === null ? {} : { convertedFrom: 'doc' as const }) },
      bytes,
    )
    await navigate(formFilePath(id), { state: { uploaded: true } })
  }

  /** 읽는 동안 버튼을 막고, 읽지 못하면 까닭을 보여 준다. */
  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setProblem(null)
    try {
      await work()
    } catch (error) {
      setProblem(problemOf(error))
    } finally {
      setBusy(false)
    }
  }

  const takeFile = (chosen: File | undefined) => {
    if (chosen === undefined) return
    void run(async () => {
      if (chosen.size > MAX_FORM_FILE_BYTES) throw new FormFileError('20MB보다 큰 파일은 올릴 수 없습니다.')
      await take(chosen.name, new Uint8Array(await chosen.arrayBuffer()))
    })
  }

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    takeFile(event.target.files?.[0])
    // 같은 파일을 다시 골라도 올라가게 비워 둔다.
    event.target.value = ''
  }

  const drop = (event: DragEvent) => {
    event.preventDefault()
    setOver(false)
    if (!busy) takeFile(event.dataTransfer.files[0])
  }

  const takeSample = (sample: (typeof SAMPLES)[number]) =>
    run(async () => {
      // 앱과 함께 놓인 예시 파일을 읽어 온다. 내 정보나 올린 파일을 보내는 것이 아니다.
      const response = await fetch(new URL(sample.file, new URL('./', location.href)))
      if (!response.ok) throw new FormFileError('예시 양식을 불러오지 못했습니다. 잠시 뒤에 다시 해 보세요.')
      await take(sample.name, new Uint8Array(await response.arrayBuffer()))
    })

  return (
    <section
      id="form-upload"
      onDragOver={(event) => {
        event.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={`rounded-lg border border-dashed p-6 text-center ${over ? 'border-stone-900 bg-stone-100' : 'border-stone-300 bg-white'}`}
    >
      <p className="font-medium">입사지원서 양식 파일 올리기</p>
      <p className="mt-1 text-sm text-stone-600">
        Word 파일(.docx, 옛 .doc)과 한글 파일(.hwpx)을 올릴 수 있습니다. 옛 Word 파일(.doc)은 docx로 바꿔 읽습니다. 파일을 여기로
        끌어다 놓아도 됩니다.
      </p>
      <label className={`mt-4 cursor-pointer ${buttonClass.primary} ${busy ? 'pointer-events-none bg-stone-300' : ''}`}>
        {busy ? '읽는 중…' : '파일 고르기'}
        <input id="form-file" type="file" accept={FORM_FILE_ACCEPT} onChange={pick} disabled={busy} className="sr-only" />
      </label>
      {problem && (
        <p id="form-problem" role="alert" className="mx-auto mt-4 max-w-xl rounded-md bg-red-50 px-3 py-2 text-left text-sm text-red-800">
          {problem}
        </p>
      )}
      <p className="mt-4 text-xs text-stone-500">
        옛 한글 파일(.hwp)은 한글에서 <b>파일 &gt; 다른 이름으로 저장하기</b>로 형식을 HWPX로 바꿔 저장한 뒤 올려 주세요. PDF와 엑셀
        파일은 채우지 못합니다. 올린 파일은 이 브라우저에만 저장합니다. Claude API 키를 넣어 두고 AI로 채울 때만 양식의 글이 Claude로 가고, “Claude 앱처럼 채우기”를 켜 두면 내 정보의 내용과 참고 파일의 글도 갑니다.
      </p>
      <p className="mt-3 text-sm text-stone-600">
        양식이 없으면 예시로 써 볼 수 있습니다:{' '}
        {SAMPLES.map((sample, index) => (
          <span key={sample.file}>
            {index > 0 && ' · '}
            <button type="button" disabled={busy} onClick={() => void takeSample(sample)} className="font-medium text-stone-900 underline disabled:text-stone-400">
              {sample.label}
            </button>
          </span>
        ))}
      </p>
    </section>
  )
}

const sizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))}KB` : `${(bytes / 1024 / 1024).toFixed(1)}MB`)

/** 올려 둔 양식 파일 목록. 최근에 올린 것이 위에 온다. */
function FileList({ files }: { files: FormFileRecord[] }) {
  if (files.length === 0) return null

  const remove = (file: FormFileRecord) => {
    if (window.confirm(`${file.name} 파일을 지울까요? 여기에 고친 내용도 같이 지워집니다.`)) void deleteFormFile(file.id)
  }

  return (
    <section>
      <h2 className="font-semibold">올려 둔 양식</h2>
      <ul id="form-files" className="mt-3 space-y-3">
        {[...files].reverse().map((file) => (
          <li key={file.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-stone-200 bg-white p-4">
            <div className="min-w-0 flex-1">
              <p className="font-medium break-all">{file.name}</p>
              <p className="mt-1 text-sm text-stone-500">
                {file.savedAt.slice(0, 10)} 올림 · {sizeText(file.size)} · 고친 칸 {Object.keys(file.edits).length}곳
              </p>
            </div>
            <div className="flex gap-2">
              <Link to={formFilePath(file.id)} className={buttonClass.secondary}>
                열기
              </Link>
              <button type="button" onClick={() => remove(file)} className={buttonClass.secondary}>
                삭제
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

interface Filling {
  edits: DocEdits
  filled: FillResult['filled']
  /** AI가 채울 수 있다고 판별한 칸. 문단의 key → 들어갈 항목 이름들. 화면에 표시만 한다. */
  planned?: Record<string, string>
}

/** AI가 양식을 읽고 판별한 것. 자동입력을 누르면 이대로 채운다. */
interface Plan {
  outline: DocOutline
  picks: DocPick[]
  missing: string[]
  /** Claude가 내 정보의 내용과 참고 파일을 보고 글을 직접 쓴 것인지. 아니면 picks는 항목의 틀이다. */
  smart: boolean
}

/** 양식 파일 하나를 보면서 고치는 칸. 고친 내용은 바로 저장한다. */
function Editor({ record, profile }: { record: FormFileRecord; profile: ProfileItem[] }) {
  const arrived = useLocation().state as { uploaded?: unknown } | null
  const [file, setFile] = useState<FormFile | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [initial] = useState<Filling>(() => ({ edits: record.edits, filled: record.filled }))
  const [filling, setFilling] = useState(initial)
  // 방금 올린 파일이면 올리면서 채운 결과를 알린다.
  const [notice, setNotice] = useState(() => (arrived?.uploaded === true ? fillDocNotice(record.filled) : null))
  const [saving, setSaving] = useState(false)
  // 아직 읽지 못했으면 undefined, 키가 없으면 빈 글
  const apiKey = useLiveQuery(async () => (await loadApiKey()) ?? '')
  const [aiBusy, setAiBusy] = useState(false)
  const latest = useRef(filling)
  useEffect(() => {
    latest.current = filling
  }, [filling])
  const autoStarted = useRef(false)
  const [plan, setPlan] = useState<Plan | null>(null)
  // Claude 앱처럼 채우기: 내 정보의 내용과 참고 파일을 Claude에게 보여 주고 글을 직접 쓰게 한다.
  const [smart, setSmart] = useState(true)
  // 참고 자료로 쓸 수 있는 다른 양식 파일들. 빼기로 한 것은 skipped에 적는다.
  const others = useLiveQuery(async () => (await db.files.toArray()).filter((one) => one.id !== record.id), [record.id])
  const [skipped, setSkipped] = useState<number[]>([])

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const bytes = await loadFormFileBytes(record.id)
        if (bytes === undefined) throw new FormFileError('저장해 둔 파일 내용을 찾을 수 없습니다. 파일을 다시 올려 주세요.')
        const opened = await openFormFile(record.name, bytes)
        if (live) setFile(opened)
      } catch (error) {
        if (live) setProblem(problemOf(error))
      }
    })()
    return () => {
      live = false
    }
  }, [record.id, record.name])

  // 입력하는 동안 화면이 저장을 기다리지 않도록, 화면에서 먼저 바꾸고 바로 저장한다.
  useEffect(() => {
    if (filling !== initial) void saveFormEdits(record.id, filling.edits, filling.filled)
  }, [filling, initial, record.id])

  const change = (para: DocPara, text: string) => {
    setFilling((current) => {
      const edits = { ...current.edits }
      // 원래 글로 되돌리면 고친 것으로 치지 않는다.
      if (text === para.text) delete edits[para.key]
      else edits[para.key] = text
      return { edits, filled: current.filled }
    })
  }

  const saved = profile.filter((item) => item.value.trim() !== '')
  // 참고하기로 한 다른 파일. 내 정보가 비어 있어도 이것이 있으면 자동입력을 누를 수 있다.
  const chosen = (others ?? []).filter((one) => !skipped.includes(one.id))
  const blocked =
    file === null
      ? '양식을 읽고 나면 누를 수 있습니다.'
      : saved.length === 0 && chosen.length === 0
      ? '내 정보에 내용을 적거나, 전에 쓴 지원서를 올려 두면 누를 수 있습니다.'
      : aiBusy
      ? 'AI가 양식을 읽는 중입니다. 끝나면 누를 수 있습니다.'
      : null
  const aiBlocked = blocked ?? (saved.length === 0 ? '내 정보에 내용을 적으면 누를 수 있습니다.' : null)

  const { items, values } = useMemo(() => agentItems(profile), [profile])
  const cellsOf = (one: Plan, edits: DocEdits) =>
    one.smart ? plannedTexts(one.outline, one.picks, edits) : plannedCells(one.outline, one.picks, values, edits)
  const planned = useMemo(
    () => (plan === null ? {} : cellsOf(plan, filling.edits)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan, values, filling.edits],
  )

  /** 참고하기로 한 파일들을 읽는다. 최근에 올린 것이 먼저다. 읽지 못한 파일은 뺀다. */
  const openReferences = async (): Promise<ReferenceSource[]> => {
    const sources: ReferenceSource[] = []
    for (const other of [...chosen].reverse()) {
      try {
        const bytes = await loadFormFileBytes(other.id)
        if (bytes === undefined) continue
        sources.push({ name: other.name, blocks: (await openFormFile(other.name, bytes)).blocks, edits: other.edits })
      } catch {
        // 읽지 못하는 파일은 참고하지 않는다.
      }
    }
    return sources
  }
  /** 참고하기로 한 파일들의 글. Claude에게 보여 줄 때 쓴다. */
  const readReferences = async () =>
    (await openReferences())
      .map((source) => ({ name: source.name, text: docText(source.blocks, source.edits).slice(0, 80_000) }))
      .filter((one) => one.text.trim() !== '')
  const moreOf = (missing: string[]) =>
    missing.length === 0 ? '' : ` 양식에는 있지만 내 정보에 없는 항목: ${missing.join(', ')}. 내 정보에 이 이름으로 적어 두면 다음에 채워집니다.`
  const problemText = (error: unknown) =>
    error instanceof OutlineError || error instanceof FormFileAgentError ? error.message : 'AI가 양식을 읽다가 문제가 생겼습니다. 다시 시도해 주세요.'

  /**
   * Claude가 양식을 읽고, 내 정보로 채울 수 있는 빈 칸을 판별한다. 채우지는 않고 화면에 표시만 한다.
   * 판별한 것을 돌려준다. 하지 못했으면 까닭을 알리고 null을 돌려준다.
   */
  const analyze = async (quiet = false): Promise<Plan | null> => {
    if (file === null || !apiKey || aiBusy || saved.length === 0) return null
    setAiBusy(true)
    if (!quiet) setNotice({ done: true, text: 'AI가 양식 전체를 읽고 채울 수 있는 자리를 찾는 중입니다. 양식이 길면 1분쯤 걸릴 수 있습니다…' })
    try {
      let found: Plan
      if (smart) {
        // Claude 앱처럼: 내 정보의 내용과 참고 파일, 양식에 지금 적혀 있는 글을 모두 보여 주고 글을 직접 쓰게 한다.
        const outline = outlineDoc(file.blocks, latest.current.edits, [], true)
        const mine = profile.filter((item) => item.label.trim() !== '' && item.value.trim() !== '').map((item) => ({ name: item.label.trim(), value: item.value }))
        found = { outline, smart: true, ...(await writeBlanks({ apiKey, profile: mine, references: await readReferences(), outline: outline.text })) }
      } else {
        const outline = outlineDoc(file.blocks, latest.current.edits, Object.values(values))
        found = { outline, smart: false, ...(await pickBlanks({ apiKey, items, outline: outline.text })) }
      }
      setPlan(found)
      if (!quiet) {
        const count = Object.keys(cellsOf(found, latest.current.edits)).length
        setNotice(
          count === 0
            ? { done: false, text: 'AI가 양식을 읽었지만 채울 수 있는 자리를 찾지 못했습니다.' + moreOf(found.missing) }
            : {
                done: true,
                text: `AI가 채울 수 있는 칸 ${count}곳을 찾았습니다. 파란 점선으로 표시한 칸이고, 들어갈 글이 작게 보입니다. 자동입력을 누르면 채워집니다.${moreOf(found.missing)}`,
              },
        )
      }
      return found
    } catch (error) {
      setNotice({ done: false, text: problemText(error) })
      return null
    } finally {
      setAiBusy(false)
    }
  }

  /**
   * 자동입력. 이름이 같은 칸을 채우고, Claude API 키가 있으면 AI가 판별해 둔 칸도 채운다.
   * 아직 판별하지 않았으면 먼저 판별한다. 내용을 넣는 일은 이 브라우저 안에서 한다.
   */
  const autofill = async () => {
    if (file === null) return
    // 앞서 채운 칸이 그대로 차 있는 항목은 다시 채우지 않는다. 같은 이름의 다른 칸에 또 들어가지 않게 하려는 것이다.
    const standing = filling.filled.filter((one) => (filling.edits[one.key] ?? '').trim() !== '')
    const entries = buildAutofillEntries(profile).filter((entry) => !standing.some((one) => one.label === entry.label))
    const mine = fillDoc(file.blocks, entries, filling.edits)
    // 전에 올린 지원서에서 이름이 같은 칸의 내용을 가져온다. 내 정보에 있는 항목은 내 정보가 먼저다.
    const taken = [...buildAutofillEntries(profile).flatMap((entry) => entry.names), ...standing.flatMap((one) => cellNames(one.label))]
    // AI로 채우려면 내 정보가 있어야 한다.
    const useAi = Boolean(apiKey) && saved.length > 0
    // “Claude 앱처럼 채우기”로 채울 때는 Claude가 참고 파일을 직접 읽고 양식에 맞춰 쓰므로, 여기서 먼저 옮겨 적지 않는다.
    const borrowed = useAi && smart ? [] : referenceEntries(await openReferences(), file.blocks, taken)
    const plain = fillDoc(file.blocks, borrowed, mine.edits)
    plain.filled = [...mine.filled, ...plain.filled]
    let edits = plain.edits
    let filled = [...standing, ...plain.filled]
    let added = plain.filled
    let more = referenceNotice(plain.filled, borrowed)
    if (useAi) {
      setFilling({ edits, filled })
      latest.current = { edits, filled }
      const ready = plan ?? (await analyze(true))
      if (ready === null) return
      const ai = ready.smart
        ? applyTexts(ready.outline, ready.picks, latest.current.edits)
        : applyPicks(ready.outline, ready.picks, values, latest.current.edits)
      edits = ai.edits
      filled = [...latest.current.filled, ...ai.filled]
      added = [...plain.filled, ...ai.filled]
      more += moreOf(ready.missing)
    }
    setFilling({ edits, filled })
    const labels = [...new Set(added.map((one) => one.label))]
    const written = added.filter((one) => one.label === AI_LABEL).length
    setNotice(
      written > 0
        ? {
            done: true,
            text: `AI가 양식의 ${new Set(added.map((one) => one.key)).size}곳을 채웠습니다. 초록색으로 표시한 칸입니다. AI가 쓴 글이니 틀린 곳이 없는지 꼭 확인하고 고친 뒤 내려받으세요.${more}`,
          }
        : labels.length === 0
        ? { done: false, text: (standing.length > 0 ? '더 채울 칸을 찾지 못했습니다. 남은 칸은 눌러서 직접 적을 수 있습니다.' : fillDocNotice([]).text) + more }
        : {
            done: true,
            text: `양식에 ${labels.join(', ')} 항목을 채웠습니다. 초록색으로 표시한 칸입니다. ${apiKey ? '틀린 칸이 있을 수 있으니 ' : ''}내용을 확인하고 고친 뒤 내려받으세요.${more}`,
          },
    )
  }

  // 방금 올린 파일이고 키가 있으면, AI가 한 번 읽고 채울 수 있는 칸을 표시해 둔다. 채우는 것은 자동입력을 누를 때다.
  const canAuto = arrived?.uploaded === true && file !== null && Boolean(apiKey) && saved.length > 0
  useEffect(() => {
    if (!canAuto || autoStarted.current) return
    autoStarted.current = true
    void analyze()
    // 올린 직후 한 번만 한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAuto])

  const reset = () => {
    if (!window.confirm('고친 내용과 자동입력으로 채운 내용을 모두 지우고 올린 파일의 처음 상태로 되돌릴까요?')) return
    setFilling({ edits: {}, filled: [] })
    setPlan(null)
    setNotice(null)
  }

  const download = async () => {
    if (file === null) return
    setSaving(true)
    try {
      const bytes = await file.save(filling.edits)
      const url = URL.createObjectURL(new Blob([bytes], { type: formFileType(file.kind) }))
      const link = document.createElement('a')
      link.href = url
      link.download = filledName(record.name)
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (error) {
      setNotice({ done: false, text: problemOf(error) })
    } finally {
      setSaving(false)
    }
  }

  const changed = Object.keys(filling.edits).length

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-stone-200 bg-white p-4 lg:col-start-1">
        {/* 좁은 화면에서는 버튼이 아랫줄로 내려가게, 이름 칸에 기본 너비를 준다. */}
        <div className="min-w-0 flex-1 basis-64">
          <p id="form-name" className="font-medium break-all">
            {record.name}
          </p>
          <p id="form-changed" className="mt-1 text-sm text-stone-500">
            {changed === 0 ? '아직 고친 칸이 없습니다.' : `고친 칸 ${changed}곳. 고친 내용은 이 브라우저에 바로 저장됩니다.`}
          </p>
          {record.convertedFrom === 'doc' && (
            <p id="form-converted" className="mt-1 text-xs text-amber-700">
              옛 Word 파일(.doc)을 docx로 바꿔 읽었습니다. 글과 표의 짜임은 그대로 옮겼지만 그림, 글꼴, 선의 모양 같은 꾸밈은 원래 파일과
              다를 수 있고, 내려받는 파일은 .docx입니다. 원래 모양 그대로 내야 하면 Word에서 .docx로 다시 저장해 올리세요.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={reset} disabled={changed === 0} className={buttonClass.secondary}>
            처음 상태로
          </button>
          <button id="download-filled" type="button" onClick={() => void download()} disabled={file === null || saving} className={buttonClass.primary}>
            {saving ? '만드는 중…' : '채운 파일 내려받기'}
          </button>
        </div>
      </div>

      <ProfilePanel
        profile={profile}
        blocked={blocked}
        notice={notice?.text ?? null}
        noticeIsWarning={notice?.done === false}
        onAutofill={() => void autofill()}
      >
        <p className="mt-3 text-xs text-stone-500">
          표에서 이름이 내 정보 항목과 같은 칸(성명, 연락처, E-mail 등)의 오른쪽이나 바로 아래 빈 칸에 채웁니다. 내 정보에 없는 항목은
          전에 올린 지원서에서 가져옵니다. 이미 글이 있는 칸은 건드리지 않습니다. 채워지지 않은 칸은 눌러서 직접 적으세요.
        </p>
        <div id="references" className="mt-4 border-t border-stone-200 pt-4">
          <h3 className="text-sm font-semibold">전에 올린 지원서 참고</h3>
          {(others ?? []).length === 0 ? (
            <p className="mt-1 text-xs text-stone-500">
              전에 작성한 지원서나 이력서(docx, hwpx, doc)를 양식 채우기에 먼저 올려 두면, 자동입력을 누를 때 그 파일의 표에서 이름이
              같은 칸의 내용을 가져와 이 양식의 빈 칸에 채웁니다.
            </p>
          ) : (
            <>
              <p className="mt-1 text-xs text-stone-500">
                자동입력을 누르면, 고른 파일의 표에서 이름이 같은 칸(주소, 지원동기 등)에 적혀 있던 내용을 가져와 이 양식의 빈 칸에
                채웁니다. 내 정보에 있는 항목은 내 정보로 채웁니다. 이 일은 이 브라우저 안에서만 합니다. 아래의 “Claude 앱처럼 채우기”를 켜 두었으면 Claude가 이 파일들을 읽고 대신 채웁니다.
              </p>
              {(others ?? []).map((other) => (
                <label key={other.id} className="mt-1 flex items-start gap-2 text-xs text-stone-700">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={!skipped.includes(other.id)}
                    disabled={aiBusy}
                    onChange={(event) => {
                      setSkipped((now) => (event.target.checked ? now.filter((id) => id !== other.id) : [...now, other.id]))
                      setPlan(null)
                    }}
                  />
                  <span className="break-all">{other.name}</span>
                </label>
              ))}
            </>
          )}
        </div>
        <div id="form-ai" className="mt-4 border-t border-stone-200 pt-4">
          <h3 className="text-sm font-semibold">AI로 채우기</h3>
          <p className="mt-1 text-xs text-stone-500">
            Claude API 키를 넣어 두면, 양식을 올릴 때 Claude가 파일 전체를 처음부터 끝까지 읽고 채울 자리와 들어갈 글을 정해 파란
            점선으로 표시합니다. 위의 자동입력을 누르면 그대로 채워집니다.
          </p>
          {apiKey ? (
            <div className="mt-3 rounded-md border border-stone-200 p-3 text-xs">
              <label className="flex items-start gap-2 font-medium text-stone-800">
                <input
                  id="ai-smart"
                  type="checkbox"
                  className="mt-0.5"
                  checked={smart}
                  disabled={aiBusy}
                  onChange={(event) => {
                    setSmart(event.target.checked)
                    setPlan(null)
                  }}
                />
                <span>Claude 앱처럼 채우기 (내 정보의 내용과 참고 파일을 Claude에게 보여 주기)</span>
              </label>
              <p className="mt-1 text-stone-500">
                켜면 Claude가 내 정보의 내용과 위의 “전에 올린 지원서 참고”에서 고른 파일을 직접 읽고, 칸마다 들어갈 글을 양식에 맞춰 직접 씁니다(이름을 한글·영문
                칸에 나누기, 날짜 모양 맞추기, 학력·경력 줄 채우기, 여럿 가운데 고르기). 끄면 Claude는 항목 이름만 보고 자리만 고르며,
                내 정보의 내용은 Claude로 가지 않습니다.
              </p>
            </div>
          ) : null}
          {apiKey ? (
            <button
              id="ai-fill"
              type="button"
              onClick={() => void analyze()}
              disabled={aiBlocked !== null || aiBusy}
              className={`mt-3 w-full ${buttonClass.secondary}`}
            >
              {aiBusy ? 'AI가 양식을 읽는 중…' : plan === null ? '채울 칸 판별하기' : '채울 칸 다시 판별하기'}
            </button>
          ) : null}
          {apiKey !== undefined && (
            <ApiKeyBox apiKey={apiKey} locked={aiBusy} id="form-api-key">
              이 브라우저에만 저장하고 Claude API(Anthropic)로만 보냅니다. AI가 양식을 읽을 때마다 내 계정에 API 사용료가 듭니다.
              &ldquo;Claude 앱처럼 채우기&rdquo;를 켜 두면 양식에 적힌 글 전체, 내 정보의 내용, 참고하라고 고른 파일의 글이 Claude로 갑니다.
              끄면 양식에 원래 적혀 있던 글과 내 정보의 항목 이름·종류만 가고, 내 정보의 내용과 내가 적은 칸의 글은 가지 않습니다.
            </ApiKeyBox>
          )}
        </div>
      </ProfilePanel>

      <div className="lg:col-start-1">
        {problem ? (
          <p id="form-problem" role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
            {problem}
          </p>
        ) : file === null ? null : (
          <>
            <div id="form-doc" className="overflow-x-auto rounded-lg border border-stone-300 bg-white p-6 text-sm shadow-sm sm:p-8">
              <Blocks blocks={file.blocks} filling={{ ...filling, planned }} onChange={change} top />
            </div>
            <p className="mt-3 text-xs text-stone-500">
              화면에는 글과 표만 간단히 보여 줍니다. 글꼴, 그림, 쪽 모양은 보이지 않아도 내려받은 파일에는 원래대로 들어 있습니다.
              초록색은 자동입력으로 채운 칸이고, 회색 글은 이 화면에서 고칠 수 없는 문단입니다. 내려받은 파일을 Word나 한글에서
              열어 모양을 확인한 뒤 내세요.
            </p>
          </>
        )}
      </div>
    </div>
  )
}

interface BlocksProps {
  blocks: DocBlock[]
  filling: Filling
  onChange: (para: DocPara, text: string) => void
  /** 표 밖의 문단이면 문단 사이를 띄운다. */
  top?: boolean
}

/** 자동입력으로 채운 문단인지. 채운 뒤에 비운 문단은 치지 않는다. */
const isFilled = (block: DocBlock, filling: Filling) =>
  block.kind === 'para' && (filling.edits[block.key] ?? '').trim() !== '' && filling.filled.some((one) => one.key === block.key)

function Blocks({ blocks, filling, onChange, top = false }: BlocksProps) {
  return blocks.map((block, index) =>
    block.kind === 'para' ? (
      <Para
        key={block.key}
        para={block}
        value={filling.edits[block.key] ?? block.text}
        filled={isFilled(block, filling)}
        plan={filling.planned?.[block.key]}
        top={top}
        onChange={onChange}
      />
    ) : (
      // 표에는 key로 쓸 이름이 없다. 문서의 모양은 바뀌지 않으므로 순서를 쓴다.
      <TableView key={`table-${index}`} table={block} filling={filling} onChange={onChange} />
    ),
  )
}

function TableView({ table, filling, onChange }: { table: DocTable; filling: Filling; onChange: BlocksProps['onChange'] }) {
  const total = table.widths.reduce((sum, width) => sum + width, 0)
  return (
    <table className="my-2 w-full table-fixed border-collapse">
      {total > 0 && (
        <colgroup>
          {table.widths.map((width, index) => (
            <col key={index} style={{ width: `${(width / total) * 100}%` }} />
          ))}
        </colgroup>
      )}
      <tbody>
        {table.rows.map((row, index) => (
          <tr key={index}>
            {row.map((cell) => (
              <td
                key={cell.col}
                rowSpan={cell.rowSpan}
                colSpan={cell.colSpan}
                style={cell.fill === null ? undefined : { backgroundColor: cell.fill }}
                // 자동입력으로 채운 칸은 문단보다 칸이 높아도 칸 전체를 초록색으로 보여 준다.
                className={`border border-stone-400 p-0 align-middle ${cell.blocks.some((block) => isFilled(block, filling)) ? 'bg-green-100' : ''}`}
              >
                <Blocks blocks={cell.blocks} filling={filling} onChange={onChange} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/**
 * 고칠 수 있는 칸에 글을 넣을 때와 읽을 때의 모양을 맞춘다.
 * 브라우저는 글 끝의 줄바꿈 하나를 화면에 그리지 않는다. 그래서 끝이 줄바꿈이면 하나를 더 두고, 읽을 때 하나를 뗀다.
 */
const toScreen = (text: string) => (text.endsWith('\n') ? `${text}\n` : text)
const fromScreen = (text: string) => (text.endsWith('\n') ? text.slice(0, -1) : text)

interface ParaProps {
  para: DocPara
  value: string
  filled: boolean
  /** AI가 이 칸에 넣을 수 있다고 판별한 항목 이름들. 없으면 undefined */
  plan?: string
  top: boolean
  onChange: BlocksProps['onChange']
}

/** 문단 하나. 고칠 수 있는 문단은 눌러서 바로 고친다. 글자 모양은 넣을 수 없고 글만 고친다. */
function Para({ para, value, filled, plan, top, onChange }: ParaProps) {
  const node = useRef<HTMLDivElement>(null)
  // 글은 React가 그리지 않고 직접 넣는다. 입력하는 동안 다시 그리면 커서가 맨 앞으로 튀기 때문이다.
  // 화면의 글이 값과 다를 때(자동입력, 되돌리기)만 바꿔 넣는다.
  useLayoutEffect(() => {
    const element = node.current
    if (element !== null && fromScreen(element.textContent ?? '') !== value) element.textContent = toScreen(value)
  }, [value])

  const look = `min-h-[1.6em] px-1.5 py-1 break-words whitespace-pre-wrap ${top ? 'my-0.5' : ''} ${
    para.align === 'center' ? 'text-center' : para.align === 'right' ? 'text-right' : ''
  } ${para.bold ? 'font-semibold' : ''}`

  if (!para.editable) {
    return (
      <div ref={node} data-key={para.key} title="이 문단은 이 화면에서 고칠 수 없습니다." className={`${look} text-stone-500`} />
    )
  }
  return (
    <div
      ref={node}
      data-key={para.key}
      data-filled={filled ? 'true' : undefined}
      data-plan={plan}
      title={plan === undefined ? undefined : `자동입력을 누르면 들어갑니다: ${plan}`}
      role="textbox"
      aria-multiline="true"
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck={false}
      onInput={(event) => onChange(para, fromScreen(event.currentTarget.textContent ?? ''))}
      className={`${look} cursor-text rounded-sm ${plan === undefined ? 'outline-none' : ''} hover:bg-amber-50 focus:bg-amber-50 focus:ring-2 focus:ring-stone-400 ${
        filled ? 'bg-green-100' : ''
      } ${plan === undefined ? '' : 'outline-2 -outline-offset-2 outline-sky-500 outline-dashed empty:before:text-xs empty:before:text-sky-700 empty:before:content-[attr(data-plan)]'}`}
    />
  )
}
