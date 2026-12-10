import ApiKeyBox from '../components/ApiKeyBox.tsx'
import { buttonClass } from '../components/buttonClass.ts'
import { ICON_AI_EXTENSION_VERSION } from '../extension/extensionFiles.ts'

interface AgentBoxProps {
  /** 저장된 Claude API 키. 없으면 빈 글 */
  apiKey: string
  /** 설치된 확장 프로그램이 AI 자동입력을 할 수 있는 버전인지 */
  extensionReady: boolean
  /** AI가 채우는 중인지 */
  running: boolean
  /** 지금까지 한 일 */
  log: string[]
  /** Claude가 마지막에 남긴 정리 */
  summary: string | null
  onStop: () => void
  /** AI 없이 이름이 같은 칸만 채운다. */
  onPlainFill: () => void
  /** 이름이 같은 칸만 채우기를 누를 수 없으면 true */
  plainBlocked: boolean
}

/**
 * AI 자동입력을 켜고(Claude API 키) 진행 상황을 보여 주는 칸.
 *
 * 키가 있으면 채울 때 Claude에게 지원서 양식을 보여 주고 어느 칸에 무엇을 넣을지 정하게 한다.
 * Claude에게 가는 것은 양식의 칸 이름·선택지와 내 정보의 항목 이름뿐이고, 내 정보의 내용은 확장 프로그램이
 * 이 브라우저 안에서 칸에 넣는다.
 */
export default function AgentBox({
  apiKey,
  extensionReady,
  running,
  log,
  summary,
  onStop,
  onPlainFill,
  plainBlocked,
}: AgentBoxProps) {
  const on = extensionReady && apiKey !== ''

  return (
    <section id="agent-box" className="mt-4 rounded-md border border-stone-200 bg-stone-50 p-3 text-sm text-stone-700">
      <h3 className="font-medium text-stone-900">
        AI 자동입력{' '}
        <span id="agent-state" className="ml-1 text-xs font-normal text-stone-500">
          {on ? '켜짐' : '꺼짐'}
        </span>
      </h3>

      {!extensionReady ? (
        <p id="agent-needs-update" className="mt-1 text-xs text-amber-900">
          설치된 확장 프로그램이 예전 버전이라 AI 자동입력을 할 수 없습니다. 아래에서 새 버전을 받아 바꿔 주세요.
          그때까지는 자동입력을 누르면 이름이 같은 빈 칸만 채웁니다.
        </p>
      ) : on ? (
        <p className="mt-1 text-xs text-stone-600">
          Claude가 지원서 양식을 읽고 내 정보를 알맞은 칸에 넣습니다. 이름이 조금 다른 칸, 골라서 넣는 칸,
          연·월·일이나 전화번호처럼 나눠 적는 칸도 채웁니다. 이미 내용이 있는 칸은 건드리지 않고 제출도 하지
          않습니다.
        </p>
      ) : (
        <p className="mt-1 text-xs text-stone-600">
          Claude API 키를 넣으면 Claude가 지원서 양식을 읽고 내 정보를 알맞은 칸에 넣습니다. 이름이 조금 다른
          칸, 골라서 넣는 칸, 나눠 적는 칸도 채웁니다. 키가 없으면 이름이 내 정보 항목과 같은 빈 칸만
          채웁니다.
        </p>
      )}

      {extensionReady && (
        <ApiKeyBox apiKey={apiKey} locked={running} id="agent-api-key">
          이 브라우저에만 저장하고, AI 자동입력을 할 때 Claude API(Anthropic)로만 보냅니다. AI가 채울 때마다 내
          계정에 API 사용료가 듭니다. Claude로 보내는 것은 지원서 양식의 칸 이름과 선택지, 내 정보의 항목 이름과
          내용의 종류(날짜, 전화번호 같은 것)입니다. 이 화면에서 채울 때는 내 정보의 내용을 보내지 않습니다(다른 탭에서
          아이콘을 눌러 채울 때는 처음 상태에서 내 정보의 내용과 양식 파일에 올려 둔 파일의 글도 갑니다. 아이콘을
          누르면 뜨는 창에서 끌 수 있습니다). 확장 프로그램 {ICON_AI_EXTENSION_VERSION}
          부터는 다른 탭에서 아이콘을 눌러 채울 때도 AI가 채울 수 있도록, 키의 사본을 이 브라우저의 확장 프로그램
          안에도 넣어 둡니다. 여기서 키를 지우면 그 사본도 지워집니다.
        </ApiKeyBox>
      )}

      {log.length > 0 && (
        <ol id="agent-log" aria-live="polite" className="mt-3 list-decimal space-y-1 pl-5 text-xs text-stone-600">
          {log.map((line, index) => (
            // 한 일은 뒤에만 덧붙으므로 순서를 열쇠로 써도 된다.
            <li key={index}>{line}</li>
          ))}
        </ol>
      )}
      {running && (
        <button type="button" onClick={onStop} className={`mt-3 ${buttonClass.secondary}`}>
          중단
        </button>
      )}

      {summary && !running && (
        <div id="agent-summary" className="mt-3 rounded-md bg-white px-3 py-2 text-xs text-stone-700">
          <p className="font-medium text-stone-900">Claude가 남긴 정리</p>
          <p className="mt-1 break-words whitespace-pre-wrap">{summary}</p>
        </div>
      )}

      {on && !running && (
        <button
          type="button"
          id="plain-fill"
          onClick={onPlainFill}
          disabled={plainBlocked}
          className={`mt-3 ${buttonClass.secondary}`}
        >
          AI 없이 이름이 같은 칸만 채우기
        </button>
      )}
    </section>
  )
}
