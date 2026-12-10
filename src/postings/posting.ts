import { z } from 'zod'

/**
 * 공고 데이터 규격.
 *
 * 공고가 들어오는 길(채용 사이트에서 모은 결과, Claude가 찾은 결과)과 상관없이
 * 앱에 들어오는 공고는 모두 이 규격을 따른다. 웹에서 긁어 온 내용이므로
 * 받을 때마다 `postingSchema`로 검증한다.
 *
 * 규격에 맞지 않을 때 사용자에게 보여 줄 문장은 `postingProblems.ts`에서 만든다.
 */

/** 앞뒤 공백을 떼고 한 글자 이상이어야 하는 글. 공백뿐인 값은 빈 값으로 본다. */
const requiredText = z.string().trim().min(1)

/** 지원 양식의 항목 하나. */
export const formFieldSchema = z.object({
  /** 양식에 적힌 항목 이름 그대로. 예: "지원동기" */
  label: requiredText,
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
  url: z.httpUrl(),
  company: requiredText,
  title: requiredText,
  /** 마감일(YYYY-MM-DD). 상시 채용이거나 알 수 없으면 null */
  deadline: z.iso.date().nullable().default(null),
  /** 지원 양식 항목. 수집 단계에서 알아내지 못하면 빈 배열 */
  fields: z.array(formFieldSchema).default([]),
})

export type FormField = z.infer<typeof formFieldSchema>
export type Posting = z.infer<typeof postingSchema>
