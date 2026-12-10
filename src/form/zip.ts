/** zip에 넣을 파일 하나. 글 파일은 text로, 그림 같은 파일은 bytes로 준다. */
export type ZipEntry =
  | {
      /** zip 안에서의 경로. 예: manifest.json */
      name: string
      text: string
    }
  | { name: string; bytes: Uint8Array }

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

/** zip이 파일마다 적어 두는 검사값(CRC-32). */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const LOCAL_HEADER = 30
const CENTRAL_HEADER = 46
const END_RECORD = 22
/** 파일 이름이 UTF-8이라는 표시 */
const UTF8_NAMES = 0x0800

/**
 * 파일 몇 개를 zip 하나로 묶는다. 압축은 하지 않고 그대로 담는다(stored).
 *
 * 옛 Word 파일(.doc)을 docx로 바꿀 때(docBinary.ts) docx의 파일들을 묶는 데 쓴다. 파일이 작고 몇 개뿐이라
 * 압축 라이브러리를 들이지 않고 zip의 틀만 직접 쓴다.
 */
export function zipFiles(files: ZipEntry[], modified: Date): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder()
  const entries = files.map((file) => {
    const data = 'bytes' in file ? file.bytes : encoder.encode(file.text)
    return { name: encoder.encode(file.name), data, crc: crc32(data) }
  })
  // zip은 1980년부터의 날짜를 2초 단위로 적는다.
  const time = (modified.getHours() << 11) | (modified.getMinutes() << 5) | (modified.getSeconds() >> 1)
  const date =
    ((Math.max(modified.getFullYear(), 1980) - 1980) << 9) | ((modified.getMonth() + 1) << 5) | modified.getDate()

  const bodySize = entries.reduce((sum, entry) => sum + LOCAL_HEADER + entry.name.length + entry.data.length, 0)
  const directorySize = entries.reduce((sum, entry) => sum + CENTRAL_HEADER + entry.name.length, 0)
  const bytes = new Uint8Array(new ArrayBuffer(bodySize + directorySize + END_RECORD))
  const view = new DataView(bytes.buffer)

  /** 파일마다 본문 앞과 목록에 똑같이 적는 부분: 방식, 시각, 검사값, 크기, 이름 길이 */
  const describe = (at: number, entry: (typeof entries)[number]) => {
    view.setUint16(at, 20, true) // 풀 때 필요한 zip 버전 2.0
    view.setUint16(at + 2, UTF8_NAMES, true)
    view.setUint16(at + 4, 0, true) // 압축하지 않음
    view.setUint16(at + 6, time, true)
    view.setUint16(at + 8, date, true)
    view.setUint32(at + 10, entry.crc, true)
    view.setUint32(at + 14, entry.data.length, true)
    view.setUint32(at + 18, entry.data.length, true)
    view.setUint16(at + 22, entry.name.length, true)
    // 이어지는 2바이트(덧붙임 길이)는 0으로 둔다.
  }

  let at = 0
  const offsets = entries.map((entry) => {
    const offset = at
    view.setUint32(at, 0x04034b50, true)
    describe(at + 4, entry)
    bytes.set(entry.name, at + LOCAL_HEADER)
    bytes.set(entry.data, at + LOCAL_HEADER + entry.name.length)
    at += LOCAL_HEADER + entry.name.length + entry.data.length
    return offset
  })

  entries.forEach((entry, i) => {
    view.setUint32(at, 0x02014b50, true)
    view.setUint16(at + 4, 20, true) // 만든 쪽의 zip 버전
    describe(at + 6, entry)
    view.setUint32(at + 42, offsets[i], true)
    bytes.set(entry.name, at + CENTRAL_HEADER)
    at += CENTRAL_HEADER + entry.name.length
  })

  view.setUint32(at, 0x06054b50, true)
  view.setUint16(at + 8, entries.length, true)
  view.setUint16(at + 10, entries.length, true)
  view.setUint32(at + 12, directorySize, true)
  view.setUint32(at + 16, bodySize, true)
  return bytes
}
