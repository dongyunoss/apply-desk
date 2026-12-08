# apply-desk

**실행 주소: <https://dongyunoss.github.io/apply-desk/>**

인턴 공고를 한곳에 정리하고, 저장해 둔 인적사항을 공고별 지원 양식에 맞춰 채워주는 지원 보조 웹앱입니다.

## 바로 써 보기

AI 브라우저가 없어도 예시 공고로 전체 흐름을 써 볼 수 있습니다.

1. **공고 가져오기**에서 **예시 공고 넣기**를 누른 뒤 **가져오기**를 누릅니다. 가상의 공고 5개가 저장됩니다.
2. **내 정보**에서 성명, 연락처 같은 기본 항목을 적고, **항목 추가**로 지원동기 같은 항목을 더한 뒤 **저장**합니다.
3. **공고** 목록에서 **답안**을 누르면 그 공고의 양식 항목에 내 정보가 채워져 있습니다. 공고에 맞게 고치고 항목마다 **복사**해서 지원서에 붙여넣습니다.

실제 공고는 **공고 가져오기**에서 만든 프롬프트를 AI 브라우저(Aside, Pickle Browser 등)에 주고, 받은 결과를 붙여넣어 가져옵니다.

## 기능

| ID | 기능 | 내용 |
|---|---|---|
| REQ-01 | 공고 가져오기 | 붙여넣은 결과에서 규격에 맞는 공고만 저장하고, 맞지 않는 공고는 이유를 보여 줍니다. 예시 공고 넣기 버튼이 있습니다. |
| REQ-02 | 마감일 순 목록 | 마감 임박, 마감일 없음, 마감 지남 순으로 D-day와 함께 보여 줍니다. |
| REQ-03 | 내 정보 저장 | 기본 항목 5개와 직접 추가한 항목을 저장합니다. 항목 이름이 비었거나 겹치면 저장하지 않고 이유를 알려 줍니다. |
| REQ-04 | 양식 답안 채우기 | 공고의 양식 항목에 이름이 같은 내 정보를 채우고, 공고별로 고치고, 글자 수를 세고, 항목마다 복사합니다. |
| REQ-05 | 기록 유지 | 공고, 내 정보, 공고별 답안이 새로고침하거나 브라우저를 다시 열어도 남습니다. |
| REQ-06 | 공고 삭제와 갱신 | 확인 후 삭제하고, 주소가 같은 공고는 갱신합니다. 공고를 지우면 그 공고의 답안도 지웁니다. |
| REQ-07 | AI 브라우저용 검색 프롬프트 | 찾을 조건을 적으면 프롬프트를 만들고 복사합니다. |

항목 이름을 맞출 때는 공백과 대소문자를 무시하고, 다음 묶음은 같은 항목으로 봅니다: 성명/이름, 연락처/휴대폰/휴대전화/전화번호, 이메일/E-mail/Email/메일, 학교/학교명/대학교, 전공/학과.

## 프로젝트 문서

| 문서 | 파일 |
|---|---|
| 프로젝트 헌장 | [docs/01_charter.md](docs/01_charter.md) |
| 사용자 이해 | [docs/02_user.md](docs/02_user.md) |
| 요구사항 후보 | [docs/03_requirements.md](docs/03_requirements.md) |
| MVP 범위 | [docs/04_requirements_mvp.md](docs/04_requirements_mvp.md) |
| 실행 계획 | [docs/05_plan.md](docs/05_plan.md) |
| 설계 | [docs/06_design.md](docs/06_design.md) |
| 검증 결과 | [docs/07_check.md](docs/07_check.md) |

## 데이터와 개인정보

- 공고, 내 정보, 답안은 모두 이 기기의 브라우저(IndexedDB)에만 저장합니다. 서버가 없고, 어디로도 보내지 않습니다.
- API 키나 로그인이 필요한 기능이 없습니다.
- 저장소에 들어 있는 회사 이름, 주소, 인적사항 예시는 모두 가상의 값입니다.

## 구조

기술 스택은 Vite, React, TypeScript, Tailwind CSS이고, 브라우저 저장에 Dexie(IndexedDB), 공고 규격 검증에 zod를 씁니다.

| 위치 | 역할 |
|---|---|
| [`src/domain`](src/domain) | 화면과 무관한 규칙과 그 테스트. 공고 규격, 붙여넣은 글 읽기, 마감일 정렬, 항목 이름 맞추기, 글자 수 세기 |
| [`src/db.ts`](src/db.ts) | 브라우저 저장소 읽기와 쓰기 |
| [`src/pages`](src/pages) | 화면. 공고 목록, 공고 가져오기, 내 정보, 답안 |

공고는 [`src/domain/posting.ts`](src/domain/posting.ts)의 규격을 따르는 JSON으로 들어옵니다. 예시는 [`src/domain/posting.example.json`](src/domain/posting.example.json)에 있습니다.

## 개발

```bash
npm install
```

```bash
npm run dev
```

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 개발 서버 실행 |
| `npm test` | 테스트 실행 |
| `npm run lint` | 린트 검사 |
| `npm run build` | 타입 검사 후 `dist`에 빌드 |

## 배포

GitHub Pages에 올립니다. [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)이 `claude/loving-clarke-wn1pkt` 브랜치에 push될 때마다 린트, 테스트, 빌드를 거쳐 배포합니다. 저장소의 Actions 탭에서 수동으로 실행할 수도 있습니다.

- 저장소 Settings > Pages의 Source가 **GitHub Actions**로 설정되어 있어야 합니다.
- 화면 주소는 `https://dongyunoss.github.io/apply-desk/#/profile`처럼 `#` 뒤에 붙습니다. GitHub Pages는 정적 파일만 내주기 때문에, 이렇게 해야 하위 화면에서 새로고침하거나 주소로 바로 들어와도 열립니다.
