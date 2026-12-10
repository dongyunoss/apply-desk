/** Claude가 답에 담는 조각. 글(text)이거나 도구 호출(tool_use)이다. */
export type ReplyBlock = Record<string, unknown> & { type: string }

/**
 * 테스트에서 쓰는 가짜. Claude API가 답을 조각조각 흘려보내는 것(스트리밍)을 흉내 낸 응답을 만든다.
 * 도구에 넣을 값(input)은 글자 몇 개씩 나눠 보낸다. 도구 호출에 raw가 있으면 input 대신 그 글자를 그대로 보낸다.
 * 온전한 JSON이 아닌 값이 왔을 때를 흉내 낼 때 쓴다.
 */
export function streamedReply(
  model: string,
  content: ReplyBlock[],
  stopReason = content.some((block) => block.type === 'tool_use') ? 'tool_use' : 'end_turn',
): Response {
  const events: Array<Record<string, unknown>> = [
    {
      type: 'message_start',
      message: {
        id: 'msg_test',
        type: 'message',
        role: 'assistant',
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 1 },
      },
    },
  ]
  content.forEach((block, index) => {
    if (block.type === 'tool_use') {
      const { raw, ...call } = block
      events.push({ type: 'content_block_start', index, content_block: { ...call, input: {} } })
      const json = typeof raw === 'string' ? raw : JSON.stringify(block.input)
      for (let at = 0; at < json.length; at += 7) {
        events.push({
          type: 'content_block_delta',
          index,
          delta: { type: 'input_json_delta', partial_json: json.slice(at, at + 7) },
        })
      }
    } else {
      events.push({ type: 'content_block_start', index, content_block: { type: 'text', text: '' } })
      events.push({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text } })
    }
    events.push({ type: 'content_block_stop', index })
  })
  events.push({ type: 'message_delta', delta: { stop_reason: stopReason, stop_sequence: null }, usage: { output_tokens: 20 } })
  events.push({ type: 'message_stop' })
  const body = events.map((event) => `event: ${String(event.type)}\ndata: ${JSON.stringify(event)}\n\n`).join('')
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
}
