# apply-desk

**실행 주소: <https://dongyunoss.github.io/apply-desk/>**

내려받아 적어 내는 **입사지원서 양식 파일**(Word, 한글)에, 저장해 둔 내 정보를 자동으로 채워 주는 웹앱입니다. 설치와 로그인 없이 브라우저에서 바로 씁니다. 인턴 공고를 찾아 모아 보는 **공고 찾기**가 부가 기능으로 딸려 있습니다.

*기능을 사용하기 위해서는 claude api 키가 필요합니다.

## 시연

![apply-desk 시연: 내 정보를 적고, 예시 양식을 올리면 칸이 채워지고, 고친 뒤 내려받고, 다른 양식을 전에 올린 지원서를 참고해 채우고, 공고를 찾는 과정](docs/media/demo.gif)

75초짜리 시연입니다. 배포된 실행 주소에서 가상의 인적사항으로 녹화했고, API 키는 쓰지 않았습니다. 화질이 좋은 영상은 [docs/media/demo.mp4](docs/media/demo.mp4)에 있습니다(소리 없음, 자막 포함). 전에 올린 지원서를 참고해 채우는 장면도 들어 있습니다. 공고를 찾는 동안 기다리는 14초는 잘라 냈습니다. AI로 채우기는 영상에 없습니다.

## 바로 써 보기



1. **내 정보**에서 성명, 연락처 같은 항목을 적고 **저장**합니다.
2. 첫 화면 **양식 채우기**에서 양식 파일을 올립니다. 양식이 없으면 그 화면의 예시 양식(가상의 입사지원서)을 누릅니다.
3. 이름이 내 정보 항목과 같은 칸이 채워진 채로 문서가 열립니다. 채운 칸은 초록색입니다.
4. 채워지지 않은 칸은 눌러서 직접 적습니다. 고친 내용은 바로 저장됩니다.
5. **채운 파일 내려받기**를 누르고, 내려받은 파일을 Word나 한글에서 열어 확인한 뒤 냅니다.
6. 다음 회사의 양식을 올리고 **자동입력**을 누릅니다. 앞에서 직접 적은 내용(생년월일, 주소 등)을 전에 올린 지원서에서 가져와 채웁니다.

## 화면

| 화면 | 주소 | 하는 일 |
| --- | --- | --- |
| **양식 채우기** (메인) | `#/` | 양식 파일을 올리고, 채우고, 고치고, 내려받습니다 |
| **내 정보** | `#/profile` | 양식에 채울 내용을 적어 둡니다 |
| **공고 찾기** (부가) | `#/postings` | 분야로 인턴 공고를 찾아 마감일 순으로 모아 봅니다 |

| 양식 채우기 — 올리기 | 양식 채우기 — 채운 화면 |
| --- | --- |
| ![양식 파일을 올리는 첫 화면](docs/media/main.png) | ![예시 양식에 내 정보가 초록색으로 채워진 편집 화면](docs/media/filled.png) |

| 내 정보 | 공고 찾기 |
| --- | --- |
| ![기본 항목을 적어 둔 내 정보 화면](docs/media/profile.png) | ![마감일 순으로 모인 인턴 공고 목록](docs/media/postings.png) |

화면의 인적사항은 모두 가상의 값입니다. 공고 찾기 화면의 공고는 채용 사이트에 공개된 실제 공고입니다.

## 양식 채우기

### 올릴 수 있는 파일

| 형식 | 처리 |
| --- | --- |
| Word `.docx` | 그대로 읽고, 채운 뒤 `.docx`로 내려받습니다 |
| 한글 `.hwpx` | 그대로 읽고, 채운 뒤 `.hwpx`로 내려받습니다 |
| 옛 Word `.doc` | 브라우저 안에서 docx로 바꿔 읽습니다. 내려받는 파일은 `.docx`입니다 |
| 옛 한글 `.hwp`, PDF, 엑셀 | 받지 않습니다. hwp는 한글에서 hwpx로 다시 저장해 올립니다 |

20MB보다 큰 파일과 암호가 걸린 파일도 받지 않고 까닭을 알려 줍니다.

### 자동입력

표에서 이름이 내 정보 항목과 같은 칸을 찾아, 그 오른쪽 빈 칸에 내용을 채웁니다. 오른쪽에 채울 칸이 없으면 바로 아래 빈 칸에 채웁니다.

- 이름을 맞출 때 공백, 괄호 안의 말, 대소문자를 무시하고, 다음 묶음은 같은 항목으로 봅니다: 성명/이름, 연락처/휴대폰/휴대전화/전화번호, 이메일/E-mail/Email/메일, 학교/학교명/대학교, 전공/학과.
- 틀린 칸에 채우느니 비워 둡니다. 이미 글이 있는 칸, 이름이 일부만 겹치는 칸(보호자 성명), 사진 칸처럼 길게 놓인 옆 칸에는 채우지 않습니다.
- 표 밖에 `성명: ____`처럼 적는 자리는 채우지 않습니다. 눌러서 직접 적거나 아래의 AI로 채우기를 씁니다.

### 전에 올린 지원서 참고

전에 작성한 지원서나 이력서를 양식 채우기에 올려 두면, 새 양식에서 **자동입력**을 누를 때 그 파일도 참고합니다. API 키는 필요 없고, 이 브라우저 안에서만 합니다.

- 전에 올린 파일의 표에서 "항목 이름 칸 → 그 옆(또는 바로 아래)에 적힌 내용"을 뽑아, 새 양식에서 이름이 같은 칸의 빈 자리에 채웁니다. 파일에 원래 적혀 있던 내용과 이 앱에서 채운 내용을 모두 봅니다.
- 내 정보에 있는 항목은 내 정보가 먼저입니다. 내 정보에 없는 항목(주소, 지원동기 등)만 전에 올린 파일에서 가져옵니다. 내 정보가 비어 있어도 참고할 파일이 있으면 자동입력을 누를 수 있습니다.
- 편집 화면 오른쪽의 **전에 올린 지원서 참고**에서 참고할 파일을 고릅니다. 파일이 여럿이면 최근에 올린 것이 먼저입니다.
- 채운 뒤 어느 파일에서 어떤 항목을 가져왔는지 알려 줍니다. 다른 회사에 낸 글이 그대로 들어가므로 꼭 읽어 보고 고쳐야 합니다.
- 같은 이름이 한 파일에 서로 다른 내용으로 여러 번 나오면(학력의 기간, 경력의 기간) 가져오지 않습니다.
- 아래의 "Claude 앱처럼 채우기"를 켜 두었으면 이 규칙 대신 Claude가 참고 파일을 읽고 채웁니다.

### AI로 채우기 (선택, 내 Claude API 키 필요)

칸 이름이 내 정보 항목과 다른 양식(지원자명, H.P, 전자우편)은 위 규칙으로 채워지지 않습니다. 편집 화면 오른쪽의 **AI로 채우기**에 [Claude API 키](https://platform.claude.com/settings/keys)를 넣어 두면, Claude가 양식 전체를 읽고 채울 자리를 정해 파란 점선으로 표시합니다. **자동입력**을 눌러야 채워집니다.

| 방식 | Claude로 가는 것 | Claude가 하는 일 |
| --- | --- | --- |
| **Claude 앱처럼 채우기** (처음 상태) | 양식의 글 전체, **내 정보의 내용**, 참고 파일(올려 둔 다른 양식 파일)의 글 | 칸마다 들어갈 글을 직접 씁니다. 전에 쓴 지원서를 올려 두면 거기 있는 학력, 경력 같은 것도 채웁니다 |
| 표시를 껐을 때 | 양식에 원래 적혀 있던 글, 내 정보의 항목 이름과 종류. **내용은 가지 않습니다** | 어느 항목을 어느 자리에 넣을지만 고릅니다. 내용은 브라우저가 넣습니다 |

- Claude가 양식을 읽을 때마다 내 Claude API 계정에 사용료가 듭니다. 모델은 `claude-opus-5-5`입니다.
- 자료에 없는 것은 지어내지 않고 비워 두도록, 주민등록번호·계좌번호·비밀번호는 적지 않도록 지시해 두었습니다. 그래도 Claude가 쓴 글은 틀릴 수 있으니 내려받기 전에 꼭 읽어 보세요.
- 이미 글이 있는 자리는 원래 글을 바꾸지 않고 사이에 끼워 넣는 것만 받아들입니다.
- 양식에 처음부터 적혀 있던 글은 그대로 가므로, 남의 개인정보가 적힌 파일은 AI로 채우지 마세요.

### 내려받는 파일

docx와 hwpx는 XML 파일 몇 개를 zip으로 묶은 것입니다. 앱은 본문에서 고친 문단의 글만 바꾸고, 나머지(글꼴 설정, 그림, 머리말)는 원래 바이트 그대로 옮깁니다. 문서 라이브러리 없이 직접 읽고 씁니다.

### 한계

- 화면에는 문단, 표, 굵은 글씨, 정렬만 보입니다. 글꼴, 그림, 쪽 나눔은 화면에 보이지 않지만 내려받은 파일에는 그대로 있습니다.
- 글만 고칩니다. 글꼴이나 표 모양은 바꾸지 못합니다.
- 한 문단에 글자 모양이 여럿이었으면 고친 뒤에는 첫 글의 모양 하나로 됩니다.
- 그림이나 링크가 든 문단, 내용 컨트롤, 누름틀, 변경 내용 추적이 남은 문단은 고치지 못하게 회색으로 보여 줍니다.
- doc에서 바꾼 파일은 그림, 머리글·바닥글, 글꼴, 선의 모양이 원래와 다를 수 있습니다. 원래 모양 그대로 내야 하면 Word에서 docx로 다시 저장해 올리세요.

## 공고 찾기

분야를 적고 **공고 찾기**를 누르면 사람인, 잡코리아, 링커리어의 인턴 공고를 모아 마감일 순 목록에 저장합니다. **공고 보기**는 그 사이트의 공고 페이지를 새 탭으로 엽니다. 이 화면은 공고를 찾기만 합니다.

- 세 사이트의 검색·목록 페이지를 중계 서비스 [Jina AI Reader](https://jina.ai/reader/)(`r.jina.ai`)를 거쳐 받습니다. 남의 서비스라서 멈추거나 막히면 모으지 못합니다.
- 세 사이트를 모두 받지 못하면 앱에 들어 있는 찾아 둔 공고([`collected.json`](src/postings/collected.json), 2026-12-10에 모은 것)에서 고르고, 그렇게 했다고 알려 줍니다.
- 제목에 "인턴"이 있고 마감이 지나지 않은 공고를 한 사이트에서 5개까지 고릅니다. 제목으로 가리기 때문에 엉뚱한 공고가 섞일 수 있습니다.
- 공고마다 주소, 회사, 제목, 마감일만 저장합니다.
- Claude API 키가 있으면 **Claude가 웹 검색으로 찾기**도 쓸 수 있습니다.
- 채용 사이트는 이용약관으로 자동 수집을 제한하는 일이 많습니다. 과제 시연을 넘어 계속 쓰려면 각 사이트의 약관과 공식 API를 확인해야 합니다.

## 데이터와 개인정보

- 내 정보, 올린 파일, 고친 내용, 찾아 둔 공고, API 키는 모두 **이 기기의 브라우저(IndexedDB)에만** 저장합니다. 서버가 없습니다.
- API 키를 넣지 않으면 내 정보와 올린 파일은 어디로도 가지 않습니다.
- 밖으로 나가는 요청은 세 가지뿐입니다.

| 언제 | 어디로 | 무엇이 |
| --- | --- | --- |
| 키를 넣고 AI로 채울 때 | Claude API (Anthropic) | 위 "AI로 채우기"의 표에 적은 것 |
| 공고 찾기를 누를 때 | 중계 서비스를 거쳐 세 채용 사이트 | 분야를 넣어 만든 검색 주소. 중계 서비스는 내 IP 주소와 분야를 알 수 있습니다 |
| Claude로 찾기를 누를 때 | Claude API | 분야와 오늘 날짜 |

- 여럿이 쓰는 기기에서는 쓰고 나서 올린 파일, 내 정보, API 키를 지우세요.
- 저장소의 예시 양식과 인적사항 예시는 모두 가상의 값입니다. 찾아 둔 공고만 채용 사이트에 공개된 실제 공고의 회사 이름, 제목, 마감일, 주소입니다.

## 확인한 것과 못 한 것

2026-12-10 ~ 11에 배포 주소에서 확인했습니다. 수행자가 직접 눌러 보았고, 세부 조작은 Chromium을 스크립트로 조작해 확인했습니다. 자세한 결과는 [docs/07_check.md](docs/07_check.md)에 있습니다.

- **확인한 것**: 내 정보 저장, 양식 올리기(docx, hwpx, doc), 자동입력, 전에 올린 지원서 참고, 고치기, 내려받기, 기록 유지. 내려받은 파일은 python-docx, python-hwpx로 다시 읽었고 docx는 LibreOffice에서도 열었습니다.
- **못 한 것**: 내려받은 파일을 **Microsoft Word와 한글에서 열어 보지 못했습니다.** AI로 채우기는 수행자가 실제 Claude API 키로 작동하는 것을 확인했지만, 세부 조작(칸 이름이 다른 양식, 틀린 키)은 스크립트에서 **미리 정해 둔 답으로만** 확인했습니다. 한글이나 Word가 저장한 실제 회사 양식을 앱 화면에서 올려 보지 못했습니다. 전에 올린 지원서 참고도 가상의 양식으로만 확인했습니다.

내려받은 파일이 열리지 않거나 모양이 어긋나면 원래 양식을 그대로 쓰고, 화면의 내용을 보고 옮겨 적어 주세요.

## 프로젝트 문서

| 문서 | 파일 |
| --- | --- |
| 프로젝트 헌장 | [docs/01_charter.md](docs/01_charter.md) |
| 사용자 이해 | [docs/02_user.md](docs/02_user.md) |
| 요구사항 후보 | [docs/03_requirements.md](docs/03_requirements.md) |
| MVP 범위 | [docs/04_requirements_mvp.md](docs/04_requirements_mvp.md) |
| 실행 계획 | [docs/05_plan.md](docs/05_plan.md) |
| 설계 | [docs/06_design.md](docs/06_design.md) |
| 검증 결과 | [docs/07_check.md](docs/07_check.md) |

## 구조

Vite, React, TypeScript, Tailwind CSS로 만들었고, 브라우저 저장에 Dexie(IndexedDB), 공고 규격 검증에 zod, Claude API 호출에 Anthropic SDK를 씁니다.

| 위치 | 역할 |
| --- | --- |
| [`src/form`](src/form) | **메인: 양식 채우기.** 화면([`FormFilePage.tsx`](src/form/FormFilePage.tsx)), 파일 읽기([`formFile.ts`](src/form/formFile.ts)), docx·hwpx 읽고 쓰기([`docxForm.ts`](src/form/docxForm.ts), [`hwpxForm.ts`](src/form/hwpxForm.ts), [`xml.ts`](src/form/xml.ts), [`zipFile.ts`](src/form/zipFile.ts)), doc를 docx로 바꾸기([`docBinary.ts`](src/form/docBinary.ts)), 자동입력 규칙([`formDoc.ts`](src/form/formDoc.ts)), 전에 올린 지원서 참고([`referenceFill.ts`](src/form/referenceFill.ts)), AI로 채우기([`formDocAi.ts`](src/form/formDocAi.ts), [`formFileAgent.ts`](src/form/formFileAgent.ts)) |
| [`src/profile`](src/profile) | 내 정보. 화면([`ProfilePage.tsx`](src/profile/ProfilePage.tsx)), 항목 규칙([`profile.ts`](src/profile/profile.ts)), 항목 이름 맞추기([`labels.ts`](src/profile/labels.ts)) |
| [`src/postings`](src/postings) | **부가: 공고 찾기.** 화면([`PostingsPage.tsx`](src/postings/PostingsPage.tsx), [`PostingSearch.tsx`](src/postings/PostingSearch.tsx)), 공고 모으기([`liveCollect.ts`](src/postings/liveCollect.ts), [`liveListings.ts`](src/postings/liveListings.ts)), Claude로 찾기([`postingSearch.ts`](src/postings/postingSearch.ts)), 마감일 정렬([`deadline.ts`](src/postings/deadline.ts)) |
| [`src/components`](src/components) | 여러 화면이 같이 쓰는 화면 틀, 버튼, API 키 칸 |
| [`src/db.ts`](src/db.ts) | 브라우저 저장소 읽기와 쓰기 |
| [`src/App.tsx`](src/App.tsx), [`src/paths.ts`](src/paths.ts) | 화면 틀과 주소 |
| [`public/samples`](public/samples) | 가상의 예시 양식(docx, hwpx) |
| [`scripts/collect-postings.py`](scripts/collect-postings.py) | 찾아 둔 공고를 다시 모으는 스크립트 |

Claude API를 부르는 곳은 [`src/form/formFileAgent.ts`](src/form/formFileAgent.ts)와 [`src/postings/postingSearch.ts`](src/postings/postingSearch.ts) 둘뿐입니다.

## 개발

```bash
npm install
```

```bash
npm run dev
```

| 명령 | 하는 일 |
| --- | --- |
| `npm run dev` | 개발 서버 실행 |
| `npm test` | 테스트 실행 |
| `npm run lint` | 린트 검사 |
| `npm run build` | 타입 검사 후 `dist`에 빌드 |

## 배포

GitHub Pages에 올립니다. [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)이 `claude/loving-clarke-wn1pkt` 브랜치에 push될 때마다 린트, 테스트, 빌드를 거쳐 배포합니다.

- 저장소 Settings > Pages의 Source가 **GitHub Actions**로 설정되어 있어야 합니다.
- 화면 주소는 `#/profile`처럼 `#` 뒤에 붙습니다. GitHub Pages는 정적 파일만 내주기 때문에, 이렇게 해야 하위 화면에서 새로고침하거나 주소로 바로 들어와도 열립니다.
