import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages는 /apply-desk/ 같은 하위 경로에서 열린다. 파일 주소를 상대 경로로 내보내
  // 어느 경로에 올려도 화면과 파비콘이 깨지지 않게 한다.
  base: './',
  plugins: [react(), tailwindcss()],
})
