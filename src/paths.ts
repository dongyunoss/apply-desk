/** 메인 화면: 양식 파일을 올리고 고르는 화면. */
export const FORM_FILES_PATH = '/'

/** 올려 둔 양식 파일 하나를 보면서 채우는 화면의 주소. */
export function formFilePath(id: number): string {
  return `/?id=${id}`
}

/** 내 정보 화면. */
export const PROFILE_PATH = '/profile'

/** 부가 기능: 인턴 공고를 찾아 모아 보는 화면. */
export const POSTINGS_PATH = '/postings'
