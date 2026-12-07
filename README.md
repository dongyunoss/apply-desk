# apply-desk

인턴 공고를 한곳에 정리하고, 저장해 둔 인적사항을 공고별 양식에 맞춰 채워주는 지원 보조 웹앱입니다.

지금 되는 것은 공고 가져오기와 목록입니다. 인적사항 저장과 양식 답안 생성은 아직 없습니다.

## 쓰는 법

1. **공고 가져오기** 화면에서 찾을 조건을 적고 프롬프트를 복사합니다.
2. AI 브라우저(Aside, Pickle Browser 등)에 프롬프트를 붙여넣어 공고를 찾게 합니다.
3. 에이전트가 준 결과를 그대로 붙여넣고 **가져오기**를 누릅니다. 규격에 맞는 공고만 저장하고, 맞지 않는 공고는 이유를 알려 줍니다.
4. **공고** 화면에서 마감이 가까운 순으로 봅니다. 주소가 같은 공고를 다시 가져오면 내용을 갱신합니다.

공고는 이 기기의 브라우저(IndexedDB)에만 저장합니다.

## 구조

앱과 공고 수집기를 분리합니다.

- **앱**: 브라우저에서 도는 정적 웹앱입니다. 인적사항은 브라우저에만 저장하고 서버로 보내지 않는 것을 원칙으로 합니다.
- **공고 수집기**: 지금은 사용자의 AI 브라우저가 수집기 역할을 합니다. 어떤 방식으로 수집하든 [`src/domain/posting.ts`](src/domain/posting.ts)의 규격에 맞는 JSON을 만들어 앱에 넘깁니다. 예시는 [`src/domain/posting.example.json`](src/domain/posting.example.json)에 있습니다.

기술 스택은 Vite, React, TypeScript, Tailwind CSS이고, Cloudflare Workers 무료 플랜에 올리는 것을 목표로 합니다.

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

빌드 결과를 Cloudflare Workers에 정적 파일로 올립니다. 처음 한 번은 `npx wrangler login`으로 Cloudflare 계정에 로그인해야 합니다.

```bash
npm run deploy
```
