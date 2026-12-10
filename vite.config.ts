import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { build, defineConfig, type Plugin } from 'vite'

const IIFE = '?iife'
const IIFE_ID = '\0apply-desk-iife:'

/**
 * `파일?iife`로 가져오면, 그 파일과 그것이 쓰는 모듈을 모두 묶은 스크립트 하나를 글자 그대로 돌려준다.
 *
 * 자동입력 확장 프로그램은 앱이 그 자리에서 만들어 주는 파일 묶음이다. 확장 프로그램 안에서 AI 자동입력을 돌리려면
 * 앱의 AI 자동입력 코드(Claude SDK 포함)가 import 없이 혼자 도는 파일 하나로 들어가야 한다(src/extension/runner.ts).
 * 묶은 스크립트는 `applyDeskRunner`라는 전역 이름으로 그 파일이 내보낸 것을 내놓는다.
 */
function iifeText(): Plugin {
  return {
    name: 'apply-desk:iife-text',
    enforce: 'pre',
    async resolveId(source, importer) {
      if (!source.endsWith(IIFE)) return null
      const resolved = await this.resolve(source.slice(0, -IIFE.length), importer, { skipSelf: true })
      return resolved === null ? null : `${IIFE_ID}${resolved.id}`
    },
    async load(id) {
      if (!id.startsWith(IIFE_ID)) return null
      const entry = id.slice(IIFE_ID.length)
      this.addWatchFile(entry)
      const result = await build({
        configFile: false,
        logLevel: 'warn',
        build: { write: false, minify: true, lib: { entry, formats: ['iife'], name: 'applyDeskRunner' } },
      })
      const [bundle] = Array.isArray(result) ? result : [result]
      if (!('output' in bundle)) throw new Error(`${entry}를 묶지 못했습니다`)
      const chunks = bundle.output.filter((file) => file.type === 'chunk')
      if (chunks.length !== 1) throw new Error(`${entry}가 파일 하나로 묶이지 않았습니다`)
      return `export default ${JSON.stringify(chunks[0].code)}`
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages는 /apply-desk/ 같은 하위 경로에서 열린다. 파일 주소를 상대 경로로 내보내
  // 어느 경로에 올려도 화면과 파비콘이 깨지지 않게 한다.
  base: './',
  plugins: [iifeText(), react(), tailwindcss()],
})
