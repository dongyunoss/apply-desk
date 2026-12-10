/** `파일?iife`: 그 파일과 그것이 쓰는 모듈을 모두 묶은 스크립트 하나의 글자. vite.config.ts의 iifeText가 만든다. */
declare module '*?iife' {
  const code: string
  export default code
}
