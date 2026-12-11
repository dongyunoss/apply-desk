# apply-desk

**실행 주소: <https://dongyunoss.github.io/apply-desk/>**

입사지원서 양식 파일(Word, 한글)을 올리면 AI(Claude)가 저장해 둔 내 정보로 빈 칸을 채워 주는 웹앱입니다. 설치와 로그인 없이 브라우저에서 씁니다. 인턴 공고를 찾는 **공고 찾기**가 부가 기능으로 있습니다.

*자동입력을 쓰려면 Claude API 키가 필요합니다. 키가 없으면 양식을 올려 직접 적고 내려받는 것까지만 됩니다.

## 시연

![apply-desk 시연](docs/media/demo.gif)

영상: [docs/media/demo.mp4](docs/media/demo.mp4) (50초, 소리 없음, 가상의 인적사항). 배포된 실행 주소에서 찍었다. 영상 속 AI 응답은 미리 정해 둔 답이고, 실제로 쓸 때는 Claude API 키를 넣어야 채워진다. 공고 찾기 장면은 실제 채용 사이트에서 모은 결과이며 기다리는 시간은 잘라 냈다.

## 쓰는 법

1. **내 정보**에 성명, 연락처 같은 항목을 적고 저장합니다.
2. **양식 채우기**에서 양식 파일을 올립니다. 없으면 예시 양식을 누릅니다.
3. 오른쪽 **AI로 채우기**에 [Claude API 키](https://platform.claude.com/settings/keys)를 넣습니다.
4. **자동입력**을 누릅니다. AI가 양식을 읽고 빈 칸을 채웁니다(초록색).
5. 틀리거나 빈 칸은 눌러서 고칩니다.
6. **채운 파일 내려받기**를 누르고, Word나 한글에서 확인한 뒤 냅니다.

## 기능

| 기능 | 내용 |
| --- | --- |
| 양식 올리기 | `.docx`, `.hwpx`, 옛 `.doc`(docx로 바꿔 읽음). 20MB까지. `.hwp`, PDF는 안 됩니다 |
| 자동입력 | AI가 양식 전체를 읽고 채울 자리와 글을 정합니다. 칸 이름이 달라도(지원자명, H.P), 표 밖의 자리도 채웁니다. 이미 글이 있는 칸은 건드리지 않습니다 |
| 전에 올린 지원서 참고 | 전에 올린 지원서를 AI가 같이 읽고, 내 정보에 없는 내용(주소, 학력, 지원동기)도 채웁니다. 참고할 파일은 화면에서 고릅니다 |
| 고치기 | 칸을 눌러 바로 적습니다. 바로 저장됩니다 |
| 내려받기 | 고친 글만 바꾸고 나머지는 원래 파일 그대로입니다 |
| 공고 찾기 (부가) | 분야를 적으면 사람인, 잡코리아, 링커리어의 인턴 공고를 마감일 순으로 모읍니다 |

## 개인정보

- 내 정보, 올린 파일, API 키는 **이 브라우저에만** 저장합니다. 서버가 없습니다.
- 키를 넣지 않으면 내 정보와 파일은 어디로도 가지 않습니다.
- 자동입력을 누르면 양식의 글, 내 정보의 내용, 참고하라고 고른 파일의 글이 Claude API로 갑니다. **Claude 앱처럼 채우기**를 끄면 내 정보의 내용과 참고 파일은 가지 않고 항목 이름만 갑니다.
- 공고 찾기는 중계 서비스(`r.jina.ai`)를 거쳐 채용 사이트에 검색 주소를 보냅니다.
- 저장소의 예시 값은 모두 가상입니다.

## 한계

- 화면에는 글과 표만 보입니다. 글꼴과 그림은 내려받은 파일에 그대로 있습니다.
- AI가 쓴 글은 틀릴 수 있습니다. 내려받기 전에 꼭 읽어 보세요.
- 자동입력을 쓸 때마다 내 Claude API 계정에 사용료가 듭니다(모델 `claude-opus-5-5`).
- 내려받은 파일을 Microsoft Word와 한글에서 열어 보는 확인은 하지 못했습니다. 자세한 것은 [docs/07_check.md](docs/07_check.md)에 있습니다.

## 프로젝트 문서

[01 헌장](docs/01_charter.md) · [02 사용자](docs/02_user.md) · [03 요구사항 후보](docs/03_requirements.md) · [04 MVP 범위](docs/04_requirements_mvp.md) · [05 계획](docs/05_plan.md) · [06 설계](docs/06_design.md) · [07 검증](docs/07_check.md)

## 구조와 개발

Vite, React, TypeScript, Tailwind CSS. 저장은 IndexedDB(Dexie), Claude 호출은 Anthropic SDK.

| 위치 | 역할 |
| --- | --- |
| [`src/form`](src/form) | 메인. 양식 읽고 쓰기, AI 자동입력 |
| [`src/profile`](src/profile) | 내 정보 |
| [`src/postings`](src/postings) | 부가. 공고 찾기 |
| [`src/db.ts`](src/db.ts) | 브라우저 저장소 |

```bash
npm install
```

```bash
npm run dev
```

`npm test`, `npm run lint`, `npm run build`도 있습니다. 브랜치에 push하면 [GitHub Actions](.github/workflows/deploy.yml)가 GitHub Pages에 배포합니다.
