const base = 'w-full rounded-md border bg-white px-3 py-2 placeholder:text-stone-400'

/** 입력 칸에 같이 쓰는 모양 */
export const fieldClass = `${base} border-stone-300 text-sm`

/** 고쳐야 할 내용이 있는 입력 칸 */
export const invalidFieldClass = `${base} border-red-500 text-sm`

/** JSON처럼 글자 폭이 같아야 읽기 좋은 내용을 넣는 입력 칸 */
export const codeFieldClass = `${base} border-stone-300 font-mono text-xs`
