import { fillFormOnPage } from '../domain/autofillPage.ts'
import { agentOnPage } from '../domain/pageAgent.ts'
import { SOURCE_DOMAINS, SOURCE_NAMES } from '../domain/sources.ts'
import type { ZipEntry } from '../domain/zip.ts'
import background from './background.js?raw'
import bridge from './bridge.js?raw'
import watch from './watch.js?raw'

/** 확장 프로그램의 버전. 확장 프로그램의 파일이나 주고받는 말이 바뀌면 올린다. */
export const EXTENSION_VERSION = '1.3.0'

/** AI 자동입력을 할 수 있는 가장 낮은 확장 프로그램 버전. 이보다 낮으면 이름이 같은 칸 채우기만 된다. */
export const AGENT_EXTENSION_VERSION = '1.1.0'

/**
 * 누르지 않아도 채우기(자동으로 채우기)를 할 수 있는 가장 낮은 확장 프로그램 버전.
 * 이 버전부터 채용 사이트 페이지에 칸이 새로 보였다고 알려 주고, 다른 탭이나 창에 열린 채용 사이트 페이지도 채운다.
 */
export const AUTO_EXTENSION_VERSION = '1.2.0'

/**
 * 사람인, 잡코리아, 링커리어가 아닌 사이트도 사용자가 허용하면 채울 수 있는 가장 낮은 확장 프로그램 버전.
 */
export const SITES_EXTENSION_VERSION = '1.3.0'

/** 설치된 확장 프로그램의 버전이 needed 이상인지 본다. */
export function versionAtLeast(installed: string, needed: string): boolean {
  const numbers = (version: string) => version.split('.').map((part) => Number.parseInt(part, 10) || 0)
  const [have, want] = [numbers(installed), numbers(needed)]
  for (let index = 0; index < Math.max(have.length, want.length); index++) {
    const difference = (have[index] ?? 0) - (want[index] ?? 0)
    if (difference !== 0) return difference > 0
  }
  return true
}

/** 내려받는 파일의 이름. 압축을 풀면 같은 이름의 폴더가 된다. */
export const EXTENSION_ZIP_NAME = 'apply-desk-extension.zip'

/**
 * 확장 프로그램이 붙을 앱 주소를 브라우저의 주소 규칙(match pattern)으로 바꾼다.
 * 포트는 적지 않는다. 적지 않으면 어느 포트든 맞는다.
 */
function appPattern(appUrl: string): string {
  const { protocol, hostname, pathname } = new URL(appUrl)
  return `${protocol}//${hostname}${pathname}*`
}

/**
 * 자동입력 확장 프로그램의 파일들을 만든다. appUrl은 이 앱이 열려 있는 주소(끝이 /인 폴더 주소)다.
 *
 * 확장 프로그램은 그 주소의 앱 화면과 사람인, 잡코리아, 링커리어 페이지에서 동작한다.
 * 다른 https 사이트는 사용자가 하나씩 허용해야 닿는다(optional_host_permissions). 설치만으로는 닿지 않는다.
 * 채용 사이트 페이지에는 적는 칸이 새로 보였는지만 알리는 watch.js가 붙는다.
 * 칸을 채우는 코드는 즐겨찾기 버튼과 같은 함수(fillFormOnPage)를, AI 자동입력이 양식을 읽고 만지는 코드는
 * agentOnPage를 글자 그대로 담는다.
 */
export function extensionFiles(appUrl: string): ZipEntry[] {
  const app = appPattern(appUrl)
  const sites = SOURCE_DOMAINS.map((domain) => `https://*.${domain}/*`)
  const manifest = {
    manifest_version: 3,
    name: 'apply-desk 자동입력',
    version: EXTENSION_VERSION,
    description: `apply-desk의 지원하기 화면을 열어 둔 동안, ${SOURCE_NAMES}와 내가 허용한 사이트의 페이지에 지원서 칸이 보이면 내 정보를 채웁니다.`,
    permissions: ['scripting'],
    host_permissions: [app, ...sites],
    // 다른 사이트는 지원하기 화면에서 그 사이트를 열 때 브라우저가 묻고, 허용한 사이트에만 닿는다.
    optional_host_permissions: ['https://*/*'],
    background: { service_worker: 'background.js' },
    content_scripts: [
      // 첫째는 앱 화면에 붙는 bridge.js여야 한다. background.js가 이 순서로 앱의 주소 규칙을 읽는다.
      { matches: [app], js: ['bridge.js'], run_at: 'document_start' },
      { matches: sites, js: ['watch.js'], run_at: 'document_idle', all_frames: true },
    ],
  }
  const fill = [
    '// apply-desk 앱의 칸 채우기 코드(src/domain/autofillPage.ts)에서 만든 파일.',
    '// 채용 사이트 페이지 안에서 실행된다. 이름이 맞는 빈 칸에만 채우고, 제출은 하지 않는다.',
    'self.applyDeskFill = function (entries, withTop) {',
    '  // apply-desk 화면 자체(그 탭의 맨 위 페이지)는 채우지 않는다. 다른 탭에 열린 채용 사이트 페이지는 맨 위 페이지도 채운다.',
    '  if (!withTop && window === window.top) return null',
    `  return (${fillFormOnPage.toString()})(entries, true)`,
    '}',
    '',
  ].join('\n')

  const agent = [
    '// apply-desk 앱의 AI 자동입력 코드(src/domain/pageAgent.ts)에서 만든 파일.',
    '// 채용 사이트 페이지 안에서 실행된다. 양식의 칸 이름과 선택지를 읽고, 시킨 칸을 채우거나 선택지를 펼치는 버튼을 누른다.',
    '// 이미 내용이 있는 칸은 건드리지 않고, 제출 버튼이나 제출·저장·동의 같은 말이 적힌 것은 누르지 않는다.',
    'self.applyDeskAgent = function (command, withTop) {',
    '  // apply-desk 화면 자체(그 탭의 맨 위 페이지)는 읽지도 만지지도 않는다. 다른 탭에 열린 채용 사이트 페이지는 맨 위 페이지도 본다.',
    '  if (!withTop && window === window.top) return null',
    `  return (${agentOnPage.toString()})(command)`,
    '}',
    '',
  ].join('\n')

  return [
    { name: 'manifest.json', text: `${JSON.stringify(manifest, null, 2)}\n` },
    { name: 'background.js', text: background },
    { name: 'bridge.js', text: bridge },
    { name: 'watch.js', text: watch },
    { name: 'fill.js', text: fill },
    { name: 'agent.js', text: agent },
  ]
}
