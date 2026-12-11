# 05. 실행 계획: apply-desk

> **진행 방식: 하이브리드.** 문서와 단계는 예측형(워터폴) 순서(헌장 → 사용자 → 요구사항 → 계획 → 설계 → 검증)로 구성했다. 실제 개발은 만들고, 써 보고, 고치는 반복·점증 방식으로 했다. 중간에 바뀐 범위는 [01_charter.md](01_charter.md) 8절에 기록했다.

[04_requirements_mvp.md](04_requirements_mvp.md)에서 확정한 [REQ-01](04_requirements_mvp.md#req-01) ~ [REQ-08](04_requirements_mvp.md#req-08)만 계획에 넣었다. 보류한 [REQ-09](04_requirements_mvp.md#req-09) ~ [REQ-12](04_requirements_mvp.md#req-12)의 작업은 없다. 범위가 두 번 바뀌어([01_charter.md](01_charter.md) 8절) 실제로 한 날짜대로 적었다.

## 1. 역할

| 역할 | 담당 | 하는 일 |
| --- | --- | --- |
| 기획, 검토, 검증 | 이동윤 | 범위 결정, 구현 지시, 결과 확인, 시연, 과제 제출 |
| 구현, 자동 확인 | AI 코딩 도구(Claude Code) | 지시에 따라 코드와 문서를 쓰고 테스트와 브라우저 조작 스크립트를 돌린다. 이는 사용자가 확인하기 이전 의도대로 정상 작동하는지 1차적으로 확인하는 방식이며, 최종 점검은 사용자가 한다.|

## 2. 작업 목록

| TASK ID | 작업 | 요구사항 | 담당자 | 선행 | 일정 | 결과물 | 완료 확인 방법 | 상태 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| <a id="task-01"></a>TASK-01 | 뼈대, 브라우저 저장소, 배포 | [REQ-06](04_requirements_mvp.md#req-06) | 이동윤 / Claude Code | 없음 | 12/07~08 | 실행 주소 | 실행 주소로 접속된다 | 완료 |
| <a id="task-02"></a>TASK-02 | 내 정보 저장 | [REQ-01](04_requirements_mvp.md#req-01), [REQ-06](04_requirements_mvp.md#req-06) | 이동윤 / Claude Code | [TASK-01](#task-01) | 12/08 | 내 정보 화면 | 저장하고 새로고침해 본다 | 완료 |
| <a id="task-03"></a>TASK-03 | 공고 찾기 | [REQ-08](04_requirements_mvp.md#req-08) | 이동윤 / Claude Code | [TASK-01](#task-01) | 12/07~09 | 공고 찾기 화면 | 분야로 찾아 목록 순서를 본다 | 완료 |
| <a id="task-04"></a>TASK-04 | 양식(docx, hwpx) 읽기, 고치기, 내려받기 | [REQ-02](04_requirements_mvp.md#req-02), [REQ-04](04_requirements_mvp.md#req-04), [REQ-05](04_requirements_mvp.md#req-05) | 이동윤 / Claude Code | [TASK-01](#task-01) | 12/10 | 양식 채우기 화면 | 예시 양식을 고쳐 내려받고 다시 읽는다 | 완료 |
| <a id="task-05"></a>TASK-05 | AI 자동입력 | [REQ-03](04_requirements_mvp.md#req-03), [REQ-07](04_requirements_mvp.md#req-07) | 이동윤 / Claude Code | [TASK-02](#task-02), [TASK-04](#task-04) | 12/10 | 자동입력 버튼 | 칸 이름이 다른 양식이 채워지는지, 무엇이 Claude로 가는지 본다 | 완료 |
| <a id="task-06"></a>TASK-06 | 옛 Word 파일(.doc) 읽기 | [REQ-02](04_requirements_mvp.md#req-02) | 이동윤 / Claude Code | [TASK-04](#task-04) | 12/10 | doc → docx 변환 | doc를 올려 표가 맞게 나오는지 본다 | 완료 |
| <a id="task-07"></a>TASK-07 | 구조 바꾸기: 양식 채우기를 메인으로, 공고는 찾기만 | [REQ-01](04_requirements_mvp.md#req-01) ~ [REQ-08](04_requirements_mvp.md#req-08) | 이동윤 / Claude Code | [TASK-03](#task-03), [TASK-05](#task-05), [TASK-06](#task-06) | 12/10 | 세 화면 | 없앤 화면이 없고 남긴 기능이 되는지 본다 | 완료 |
| <a id="task-08"></a>TASK-08 | 전에 올린 지원서 참고 | [REQ-03](04_requirements_mvp.md#req-03), [REQ-07](04_requirements_mvp.md#req-07) | 이동윤 / Claude Code | [TASK-07](#task-07) | 12/11 | 참고할 파일 고르는 칸 | 전에 올린 지원서의 내용이 채워지는지 본다 | 완료 |
| <a id="task-09"></a>TASK-09 | 자동입력을 AI 방식 하나로 통일 | [REQ-03](04_requirements_mvp.md#req-03), [REQ-07](04_requirements_mvp.md#req-07) | 이동윤 / Claude Code | [TASK-08](#task-08) | 12/11 | 자동입력 버튼 하나 | 키가 없으면 못 누르고, 있으면 AI가 채우는지 본다 | 완료 |
| <a id="task-10"></a>TASK-10 | 문서 01 ~ 07, README | [REQ-01](04_requirements_mvp.md#req-01) ~ [REQ-08](04_requirements_mvp.md#req-08) | 이동윤 / Claude Code | [TASK-09](#task-09) | 12/10~11 | 문서 7개 | 문서 사이에서 요구사항 ID와 완료 기준 번호가 맞는지 대조한다 | 완료 |
| <a id="task-11"></a>TASK-11 | 요구사항별 검증 | [REQ-01](04_requirements_mvp.md#req-01) ~ [REQ-08](04_requirements_mvp.md#req-08) | 이동윤 / Claude Code | [TASK-09](#task-09) | 12/10~11 | 07_check.md | 완료 기준 번호마다 판정이 있다 | 완료 |
| <a id="task-12"></a>TASK-12 | 시연 영상, 제출 | [REQ-01](04_requirements_mvp.md#req-01) ~ [REQ-08](04_requirements_mvp.md#req-08) | 이동윤 | [TASK-10](#task-10), [TASK-11](#task-11) | 12/11 | 영상, 제출 | 과제 안내문의 제출 전 점검표를 확인한다 | 남음 |

## 3. 작업 순서

다음 모식도와 같이 작업이 진행된다. 

```mermaid
flowchart TD
    subgraph D1["12/07 ~ 09 바탕"]
        T1["TASK-01 뼈대·저장소·배포"]
        T2["TASK-02 내 정보 저장"]
        T3["TASK-03 공고 찾기"]
    end
    subgraph D2["12/10 핵심 기능"]
        T4["TASK-04 양식 읽기·고치기·내려받기"]
        T5["TASK-05 AI 자동입력"]
        T6["TASK-06 doc 읽기"]
        T7["TASK-07 구조 바꾸기"]
    end
    subgraph D3["12/11 마무리"]
        T8["TASK-08 전에 올린 지원서 참고"]
        T9["TASK-09 자동입력을 AI로 통일"]
        T10["TASK-10 문서"]
        T11["TASK-11 검증"]
        T12["TASK-12 영상·제출"]
    end
    T1 --> T2
    T1 --> T3
    T1 --> T4
    T2 --> T5
    T4 --> T5
    T4 --> T6
    T3 --> T7
    T5 --> T7
    T6 --> T7
    T7 --> T8
    T8 --> T9
    T9 --> T10
    T9 --> T11
    T10 --> T12
    T11 --> T12
```

한 줄로 보면: 뼈대(01) → 내 정보(02)·공고 찾기(03)·양식(04) → 자동입력(05)·doc(06) → 구조 바꾸기(07) → 지원서 참고(08) → AI로 통일(09) → 문서(10)·검증(11) → 제출(12).

## 4. 마일스톤

| 번호 | 날짜 | 마일스톤 | 판단 기준 | 상태 |
| --- | --- | --- | --- | --- |
| M1 | 12/08 | 실행 주소 공개 | [TASK-01](#task-01) 완료 | 달성 |
| M2 | 12/10 | 핵심 흐름 완성 | [TASK-04](#task-04), [TASK-05](#task-05) 완료 | 달성 |
| M3 | 12/10 | 범위 확정 | [TASK-07](#task-07) 완료 | 달성 |
| M4 | 12/11 | 기능 확정, 문서와 검증 | [TASK-08](#task-08) ~ [TASK-11](#task-11) 완료 | 달성 |
| M5 | 12/11 | 제출 | [TASK-12](#task-12) | 남음 |

## 5. 주요 위험과 대응

| 번호 | 위험 | 가능성 | 영향 | 관련 작업 | 대응 |
| --- | --- | --- | --- | --- | --- |
| R1 | 틀린 칸에 채운다 | 중 | 상 | [TASK-05](#task-05), [TASK-09](#task-09) | AI가 고른 자리와 글을 먼저 표시하고 눌러야 채운다. 글이 있는 칸은 건드리지 않는다. 채운 칸을 색으로 표시한다 |
| R2 | 내려받은 파일이 Word나 한글에서 깨진다 | 중 | 상 | [TASK-04](#task-04), [TASK-12](#task-12) | 고친 글만 바꾼다. python-docx, python-hwpx, LibreOffice로 다시 읽는다. Word와 한글에서 여는 것은 수행자가 확인한다 |
| R3 | AI로 채울 때 개인정보가 나가는 것을 모른다 | 중 | 상 | [TASK-05](#task-05) | 무엇이 가는지 화면에 적고, 내용을 보내지 않는 방식을 고를 수 있게 한다 |
| R4 | 사용자에게 Claude API 키가 없다 | 중 | 상 | [TASK-09](#task-09) | 키가 필요하다고 알린다. 키 없이도 올리기·직접 고치기·내려받기는 된다 |
| R5 | 범위를 바꾸면서 남긴 기능이 깨진다 | 중 | 상 | [TASK-07](#task-07), [TASK-09](#task-09) | 바꾼 뒤 브라우저 확인을 다시 돌린다 |
| R6 | 저장소나 영상에 실제 개인정보가 들어간다 | 하 | 상 | [TASK-12](#task-12) | 가상의 값만 쓴다 |
