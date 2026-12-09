/** 이 공고를 고른 지원서 채우기 화면의 주소. 공고 주소를 그대로 넘기므로 주소 인코딩이 필요하다. */
export function answersPath(postingUrl: string): string {
  return `/answers?url=${encodeURIComponent(postingUrl)}`
}
