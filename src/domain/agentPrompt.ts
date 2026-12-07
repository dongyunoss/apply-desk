import example from './posting.example.json'

/** AI 브라우저 에이전트에게 공고를 찾아 달라고 시킬 때 쓰는 프롬프트. */
export function buildAgentPrompt(conditions: string): string {
  return `아래 조건에 맞는, 지금 지원할 수 있는 인턴 채용 공고를 웹에서 찾아 주세요.

조건: ${conditions.trim() || '따로 없음'}

방법
- 채용 사이트와 회사 채용 페이지를 검색해 공고를 최대 10개까지 찾습니다.
- 공고마다 원문 페이지를 직접 열어 내용을 확인합니다. 검색 결과에 나온 요약만 보고 적지 않습니다.
- 마감일이 지난 공고는 제외합니다.
- 공고에 지원서 양식이나 자기소개서 문항이 나와 있으면 항목 이름을 그대로 옮깁니다.
- 확인하지 못한 내용은 추측하지 않습니다. 마감일을 모르면 null, 양식 항목을 모르면 빈 배열로 둡니다.
- 로그인, 회원가입, 지원서 제출, 개인정보 입력은 하지 않습니다.

출력
설명 없이 JSON 배열 하나만 코드 블록으로 출력합니다. 공고 하나는 다음과 같이 적습니다.

- url: 공고 원문 주소
- company: 회사 이름
- title: 공고 제목
- deadline: 마감일. "YYYY-MM-DD" 형식이고, 상시 채용이거나 모르면 null
- fields: 지원 양식 항목의 배열
  - label: 양식에 적힌 항목 이름
  - type: 이름이나 연락처처럼 한 줄로 답하면 "short", 자기소개서처럼 서술하면 "long"
  - maxLength: 글자 수 제한이 있을 때만 숫자로 적고, 없으면 생략

예시
${JSON.stringify([example], null, 2)}
`
}
