/** 하던 일에 따라 달라지는 문장 */
export interface ErrorWords {
  /** 사용자가 중단했을 때 */
  stopped: string
  /** 까닭을 알 수 없는 문제가 생겼을 때 */
  failed: string
  /** API 키에 이 일을 할 권한이 없을 때 */
  forbidden: string
}

/** Claude API를 부르다 난 오류를 사용자에게 보여 줄 문장으로 바꾼다. */
export function explainClaudeError(
  error: unknown,
  sdk: typeof import('@anthropic-ai/sdk'),
  words: ErrorWords,
): string {
  if (error instanceof sdk.APIUserAbortError) return words.stopped
  if (error instanceof sdk.APIConnectionTimeoutError) {
    return '응답이 너무 오래 걸려 멈췄습니다. 잠시 뒤에 다시 시도해 주세요.'
  }
  if (error instanceof sdk.APIConnectionError) {
    return 'Claude API에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.'
  }
  if (!(error instanceof sdk.APIError)) return words.failed

  // 스트리밍 도중에 난 오류는 상태 코드가 없으므로 오류 종류를 먼저 본다.
  const kind = error.type ?? error.status
  if (kind === 'authentication_error' || kind === 401) {
    return 'API 키가 맞지 않습니다. 키를 지우고 다시 넣어 주세요.'
  }
  if (kind === 'billing_error' || kind === 402 || /credit balance/i.test(error.message)) {
    return 'API 사용 금액(크레딧)이 부족합니다. Claude 콘솔에서 충전한 뒤 다시 시도해 주세요.'
  }
  if (kind === 'permission_error' || kind === 403) return words.forbidden
  if (kind === 'rate_limit_error' || kind === 429) {
    return '짧은 시간에 요청이 너무 많았습니다. 1분쯤 뒤에 다시 시도해 주세요.'
  }
  if (kind === 'overloaded_error' || kind === 'api_error' || kind === 'timeout_error' || (error.status ?? 0) >= 500) {
    return 'Claude API가 지금 혼잡합니다. 잠시 뒤에 다시 시도해 주세요.'
  }
  // 미리 알아 둔 경우가 아니면 API가 알려 준 이유를 그대로 붙여, 무엇을 고쳐야 할지 찾을 수 있게 한다.
  const code = error.status ? ` (오류 코드 ${error.status})` : ''
  const reason = error.apiMessage ? ` API가 알려 준 이유: ${error.apiMessage}` : ''
  return `Claude API가 요청을 받아들이지 않았습니다${code}.${reason}`
}
