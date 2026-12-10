/** 이 공고를 고른 지원서 채우기 화면의 주소. 공고 주소를 그대로 넘기므로 주소 인코딩이 필요하다. */
export function answersPath(postingUrl: string): string {
  return `/answers?url=${encodeURIComponent(postingUrl)}`
}

/** 이 공고의 채용 사이트 페이지를 앱 안에서 여는 지원하기 화면의 주소. */
export function applyPath(postingUrl: string): string {
  return `/apply?url=${encodeURIComponent(postingUrl)}`
}

/** 올려 둔 양식 파일 하나를 보면서 고치는 화면의 주소. */
export function formFilePath(id: number): string {
  return `/file?id=${id}`
}
