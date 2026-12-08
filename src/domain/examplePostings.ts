import { dateAfter } from './deadline.ts'
import type { FormField, Posting } from './posting.ts'

const short = (label: string): FormField => ({ label, type: 'short' })
const long = (label: string, maxLength?: number): FormField => ({ label, type: 'long', maxLength })

/**
 * AI 브라우저 없이도 앱을 써 볼 수 있게 넣어 주는 예시 공고 5개.
 * 회사와 주소는 모두 가상이고, 마감일은 언제 눌러도 같은 화면이 나오도록 오늘 기준으로 만든다.
 */
export function buildExamplePostings(today: Date): Posting[] {
  return [
    {
      url: 'https://example.com/careers/yesi-tech/frontend-intern',
      company: '예시테크',
      title: '프론트엔드 개발 인턴',
      deadline: dateAfter(today, 2),
      fields: [
        short('성명'),
        short('연락처'),
        short('이메일'),
        short('학교'),
        short('전공'),
        long('지원동기', 500),
        long('자기소개', 1000),
      ],
    },
    {
      url: 'https://example.com/careers/gasang-soft/backend-intern',
      company: '가상소프트',
      title: '백엔드 개발 체험형 인턴',
      deadline: dateAfter(today, 10),
      fields: [
        short('이름'),
        short('휴대폰'),
        short('E-mail'),
        short('학교명'),
        short('학과'),
        long('지원 동기', 500),
        long('프로젝트 경험', 800),
      ],
    },
    {
      url: 'https://example.com/careers/sample-labs/data-intern',
      company: '샘플랩스',
      title: '데이터 분석 인턴',
      deadline: dateAfter(today, 30),
      fields: [],
    },
    {
      url: 'https://example.com/careers/demo-commerce/planning-intern',
      company: '데모커머스',
      title: '서비스 기획 인턴 (상시 채용)',
      deadline: null,
      fields: [short('성명'), short('전화번호'), short('메일'), short('대학교'), long('자기소개', 300)],
    },
    {
      url: 'https://example.com/careers/moui-electronics/qa-intern',
      company: '모의전자',
      title: 'QA 인턴',
      deadline: dateAfter(today, -1),
      fields: [short('성명'), short('연락처'), short('이메일'), long('지원동기', 500)],
    },
  ]
}
