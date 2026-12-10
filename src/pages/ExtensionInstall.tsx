import { buttonClass } from '../components/buttonClass.ts'
import CopyButton from '../components/CopyButton.tsx'
import { SOURCE_NAMES } from '../domain/sources.ts'
import { zipFiles } from '../domain/zip.ts'
import {
  EXTENSION_SHORTCUT,
  EXTENSION_VERSION,
  EXTENSION_ZIP_NAME,
  extensionFiles,
  loadRunner,
} from '../extension/extensionFiles.ts'

/** 확장 프로그램 관리 화면의 주소. 웹 페이지에서는 이 주소로 가는 링크를 걸 수 없어 복사하게 한다. */
const EXTENSIONS_PAGE = 'chrome://extensions'

/** 지금 열려 있는 이 앱에 맞춘 확장 프로그램을 zip으로 만들어 내려받게 한다. */
async function downloadExtension() {
  // 앱이 놓인 폴더의 주소. 뒤의 #/apply?... 는 빼고, index.html로 열렸어도 폴더까지만 쓴다.
  const appUrl = new URL('./', location.href).href
  const zip = zipFiles(extensionFiles(appUrl, await loadRunner()), new Date())
  const url = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }))
  const link = document.createElement('a')
  link.href = url
  link.download = EXTENSION_ZIP_NAME
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * 자동입력 확장 프로그램을 받아 설치하는 방법을 알려 주는 칸.
 *
 * 브라우저는 한 사이트의 페이지가 다른 사이트의 페이지를 고치지 못하게 막는다. 그래서 채용 사이트의 칸은
 * 브라우저에 설치한 확장 프로그램만 채울 수 있다. 한 번 설치하면 지원서가 열린 탭에서 확장 프로그램의 아이콘을
 * 누르기만 해도 채워지고(Claude API 키를 넣어 두었으면 Claude가 양식을 읽고 채운다), 이 앱 안에 연 지원서는
 * 칸이 보일 때마다 알아서 채워진다.
 *
 * update가 참이면 예전 버전을 설치해 둔 사람에게 새 버전으로 바꾸는 방법을 알려 준다.
 */
export default function ExtensionInstall({ update = false }: { update?: boolean }) {
  return (
    <div id="extension-install" className="mt-4 rounded-md border border-stone-200 bg-stone-50 p-3 text-sm text-stone-700">
      <h3 className="font-medium text-stone-900">
        {update ? '자동입력 확장 프로그램 새 버전으로 바꾸기' : '자동입력 확장 프로그램 설치'}
      </h3>
      <p className="mt-1 text-xs text-stone-600">
        {update
          ? `새 버전(${EXTENSION_VERSION})부터는 어느 사이트에서든, 지원서가 열린 탭에서 확장 프로그램의 아이콘을 누르면 Claude가 그 페이지의 지원서 양식과 내 정보, 양식 파일에 올려 둔 지원서·이력서를 읽고 칸마다 들어갈 글을 직접 써서 채웁니다(Claude 앱처럼 채우기). Claude API 키를 넣어 두었을 때 그렇게 하고, 키가 없으면 이름이 같은 칸만 채웁니다. 이 화면을 열어 두지 않아도 됩니다.`
          : '한 번만 설치하면, 어느 사이트에서든 지원서가 열린 탭에서 확장 프로그램의 아이콘을 누르기만 해도 저장해 둔 인적사항이 채워집니다. Claude API 키를 넣어 두면 Claude가 그 페이지의 양식과 내 정보, 양식 파일에 올려 둔 지원서·이력서를 읽고 칸마다 들어갈 글을 직접 써서 채웁니다. 이 화면 안에 연 지원서는 칸이 보일 때마다 누르지 않아도 채워집니다. 컴퓨터의 Chrome, Edge, Whale 같은 크롬 계열 브라우저에서 됩니다.'}
      </p>
      <ol className="mt-3 list-decimal space-y-3 pl-5">
        <li>
          <button type="button" onClick={() => void downloadExtension()} className={buttonClass.secondary}>
            확장 프로그램 받기
          </button>
          <span className="mt-1 block">받은 {EXTENSION_ZIP_NAME} 파일의 압축을 풉니다.</span>
        </li>
        <li>
          새 탭의 주소창에 <code className="rounded bg-stone-200 px-1">{EXTENSIONS_PAGE}</code>를 넣어 열고, 오른쪽
          위의 <strong>개발자 모드</strong>를 켭니다.
          <span className="mt-1 block">
            <CopyButton text={EXTENSIONS_PAGE} label="주소 복사" />
          </span>
        </li>
        <li>
          {update && (
            <>
              예전에 설치한 <strong>apply-desk 자동입력</strong>을 삭제합니다. 그런 다음{' '}
            </>
          )}
          <strong>압축해제된 확장 프로그램을 로드합니다</strong>를 누르고, 압축을 푼 폴더(manifest.json이 들어 있는
          폴더)를 고릅니다.
        </li>
        <li>
          이 화면으로 돌아와 새로고침합니다. 이때 저장해 둔 인적사항이 확장 프로그램 안으로 복사됩니다.
        </li>
        <li>
          주소창 오른쪽의 퍼즐 모양 단추를 눌러 <strong>apply-desk 자동입력</strong>을 고정(핀)해 둡니다. 그 뒤로는
          지원서가 열린 탭에서 그 아이콘을 누르면 칸이 채워집니다. 단축키({EXTENSION_SHORTCUT})로도 됩니다.
        </li>
      </ol>
      <p className="mt-3 text-xs text-stone-500">
        확장 프로그램은 이 앱 화면과 {SOURCE_NAMES} 페이지, 그리고 내가 아이콘을 누른 탭에서만 동작합니다. 아이콘을
        누르지 않은 다른 사이트는 그 사이트의 링크를 이 앱에서 열 때 브라우저가 허용할지 묻고, 허용한 사이트에서만
        동작합니다. 아이콘을 눌렀을 때 이 앱이 닫혀 있어도 채울 수 있도록, 이 앱을 열 때마다 내 정보의 사본을 이
        브라우저의 확장 프로그램 안에 넣어 둡니다. Claude API 키를 넣어 두었으면 그 키의 사본도 같이 넣어 두고,
        아이콘을 눌렀을 때 확장 프로그램이 그 키로 Claude API(api.anthropic.com)를 부릅니다. 이때 처음 상태(Claude
        앱처럼 채우기가 켜진 상태)에서는 지원서 양식의 칸 이름과 선택지, <b>내 정보의 항목 이름과 내용</b>,{' '}
        <b>양식 파일에 올려 둔 파일의 글</b>(새로 올린 것부터 다섯 개까지. 그 사본도 확장 프로그램 안에 넣어 둡니다)이
        Claude로 갑니다. 아이콘을 누르면 뜨는 창에서 Claude 앱처럼 채우기를 끄면 양식의 칸 이름과 선택지, 내 정보의
        항목 이름과 내용의 종류만 가고 내용은 가지 않습니다. 키를 넣어 두지 않았으면 아무것도 보내지 않습니다. 사본은
        확장 프로그램을 지우면 같이 지워집니다. 브라우저의 공식 스토어에 올린 것이 아니라서 개발자 모드로 설치합니다.
      </p>
    </div>
  )
}
