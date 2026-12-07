import { z } from 'zod'

/**
 * 공고 데이터 규격.
 *
 * 수집 방식(AI 브라우저 에이전트, 예약 실행 크롤러, 직접 입력)과 상관없이
 * 앱에 들어오는 공고는 모두 이 규격을 따른다. 웹에서 긁어 온 내용이므로
 * 받을 때마다 `postingSchema`로 검증한다.
 */

/** 지원 양식의 항목 하나. */
export const formFieldSchema = z.object({
  /** 양식에 적힌 항목 이름 그대로. 예: "지원동기" */
  label: z.string().min(1),
  /** short: 이름·연락처 같은 한 줄 답, long: 자기소개서 같은 서술형 */
  type: z.enum(['short', 'long']),
  /** 글자 수 제한이 있으면 그 값 */
  maxLength: z.number().int().positive().nullish(),
})

export const postingSchema = z.object({
  /**
   * 공고 원문 주소. 같은 공고인지 판별하는 기준이다.
   * 화면에 링크로 내보내므로 http(s)만 받는다.
   */
  url: z.httpUrl({ error: 'http 또는 https 주소여야 합니다' }),
  company: z.string().min(1),
  title: z.string().min(1),
  /** 마감일(YYYY-MM-DD). 상시 채용이거나 알 수 없으면 null */
  deadline: z.iso
    .date({ error: 'YYYY-MM-DD 형식의 날짜이거나 null이어야 합니다' })
    .nullable()
    .default(null),
  /** 지원 양식 항목. 수집 단계에서 알아내지 못하면 빈 배열 */
  fields: z.array(formFieldSchema).default([]),
})

export type FormField = z.infer<typeof formFieldSchema>
export type Posting = z.infer<typeof postingSchema>
