import { fillFormOnPage } from '../domain/autofillPage.ts'
import { SOURCE_DOMAINS, SOURCE_NAMES } from '../domain/sources.ts'
import type { ZipEntry } from '../domain/zip.ts'
import background from './background.js?raw'
import bridge from './bridge.js?raw'

/** 확장 프로그램의 버전. 확장 프로그램의 파일이나 주고받는 말이 바뀌면 올린다. */
export const EXTENSION_VERSION = '1.0.0'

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
 * 확장 프로그램은 그 주소의 앱 화면과 사람인, 잡코리아, 링커리어 페이지에서만 동작한다.
 * 칸을 채우는 코드는 즐겨찾기 버튼과 같은 함수(fillFormOnPage)를 글자 그대로 담는다.
 */
export function extensionFiles(appUrl: string): ZipEntry[] {
  const app = appPattern(appUrl)
  const manifest = {
    manifest_version: 3,
    name: 'apply-desk 자동입력',
    version: EXTENSION_VERSION,
    description: `apply-desk의 지원하기 화면에서 자동입력을 누르면, 그 화면 안에 열린 ${SOURCE_NAMES} 페이지의 빈 칸에 내 정보를 채웁니다.`,
    permissions: ['scripting'],
    host_permissions: [app, ...SOURCE_DOMAINS.map((domain) => `https://*.${domain}/*`)],
    background: { service_worker: 'background.js' },
    content_scripts: [{ matches: [app], js: ['bridge.js'], run_at: 'document_start' }],
  }
  const fill = [
    '// apply-desk 앱의 칸 채우기 코드(src/domain/autofillPage.ts)에서 만든 파일.',
    '// 채용 사이트 페이지 안에서 실행된다. 이름이 맞는 빈 칸에만 채우고, 제출은 하지 않는다.',
    'self.applyDeskFill = function (entries) {',
    '  // apply-desk 화면 자체(탭의 맨 위 페이지)는 채우지 않는다.',
    '  if (window === window.top) return null',
    `  return (${fillFormOnPage.toString()})(entries, true)`,
    '}',
    '',
  ].join('\n')

  return [
    { name: 'manifest.json', text: `${JSON.stringify(manifest, null, 2)}\n` },
    { name: 'background.js', text: background },
    { name: 'bridge.js', text: bridge },
    { name: 'fill.js', text: fill },
  ]
}
