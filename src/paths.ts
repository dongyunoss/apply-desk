/** 공고의 답안 화면 주소. 공고 주소를 그대로 넘기므로 주소 인코딩이 필요하다. */
export function answersPath(postingUrl: string): string {
  return `/answers?url=${encodeURIComponent(postingUrl)}`
}
