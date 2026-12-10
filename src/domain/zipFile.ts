import { crc32 } from './zip.ts'

/**
 * 양식 파일(docx, hwpx)은 XML 파일 몇 개를 zip 하나로 묶은 것이다. 여기서는 그 zip을 읽고,
 * 고친 파일만 새 내용으로 바꿔 다시 묶는다.
 *
 * 고치지 않은 파일은 압축된 그대로 옮긴다. 파일의 순서와 압축 방식도 그대로 둔다.
 * hwpx는 맨 앞의 mimetype 파일이 압축되지 않은 채 있어야 하는데, 이렇게 하면 그것이 지켜진다.
 */

/** 양식 파일을 읽거나 다시 묶다가 생긴 문제. message는 사용자에게 그대로 보여 준다. */
export class FormFileError extends Error {}

/** zip 안의 파일 하나 */
export interface ZipPart {
  /** zip 안에서의 경로. 예: word/document.xml */
  name: string
  /** 경로의 원래 바이트. 다시 묶을 때 그대로 적는다. */
  nameBytes: Uint8Array<ArrayBuffer>
  /** 압축 방식. 0은 그대로 담음, 8은 deflate */
  method: number
  flags: number
  crc: number
  /** 풀었을 때의 크기 */
  size: number
  time: number
  date: number
  madeBy: number
  attributes: number
  /** 압축된 채로의 내용 */
  packed: Uint8Array<ArrayBuffer>
}

const END_RECORD = 0x06054b50
const CENTRAL_HEADER = 0x02014b50
const LOCAL_HEADER = 0x04034b50
const STORED = 0
const DEFLATED = 8
const ENCRYPTED = 0x0001
const UTF8_NAMES = 0x0800
/** 이보다 많은 파일이 들었거나 풀었을 때 이보다 크면 읽지 않는다. 터무니없이 부풀려 만든 zip을 막는다. */
const MAX_PARTS = 5000
const MAX_UNPACKED = 200 * 1024 * 1024

const NOT_ZIP = '양식 파일을 읽을 수 없습니다. 파일이 깨졌거나 docx, hwpx 파일이 아닙니다.'

function decodeName(bytes: Uint8Array, utf8: boolean): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    if (utf8) throw new FormFileError(NOT_ZIP)
    // 옛 방식으로 적힌 이름. 우리가 찾는 파일의 이름은 모두 영문이라, 글자를 하나씩 옮겨 두면 된다.
    return Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')
  }
}

/** zip을 읽어 안에 든 파일들을 순서대로 돌려준다. 내용은 압축된 채로 둔다. */
export function readZip(bytes: Uint8Array<ArrayBuffer>): ZipPart[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // 끝에 있는 목록의 위치 기록을 뒤에서부터 찾는다. 뒤에 붙은 설명글은 65535바이트까지다.
  let end = -1
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 22 - 0xffff); at--) {
    if (view.getUint32(at, true) === END_RECORD) {
      end = at
      break
    }
  }
  if (end === -1) throw new FormFileError(NOT_ZIP)

  const count = view.getUint16(end + 10, true)
  const directorySize = view.getUint32(end + 12, true)
  const directoryAt = view.getUint32(end + 16, true)
  if (count === 0xffff || directoryAt === 0xffffffff) throw new FormFileError('파일이 너무 커서 읽을 수 없습니다.')
  if (count > MAX_PARTS || directoryAt + directorySize > bytes.length) throw new FormFileError(NOT_ZIP)

  const parts: ZipPart[] = []
  let at = directoryAt
  let total = 0
  for (let index = 0; index < count; index++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== CENTRAL_HEADER) throw new FormFileError(NOT_ZIP)
    const flags = view.getUint16(at + 8, true)
    const method = view.getUint16(at + 10, true)
    const packedSize = view.getUint32(at + 20, true)
    const size = view.getUint32(at + 24, true)
    const nameLength = view.getUint16(at + 28, true)
    const extraLength = view.getUint16(at + 30, true)
    const commentLength = view.getUint16(at + 32, true)
    const localAt = view.getUint32(at + 42, true)
    if (flags & ENCRYPTED) throw new FormFileError('암호가 걸린 파일은 읽을 수 없습니다. 암호를 풀어 다시 저장한 뒤 올려 주세요.')
    if (packedSize === 0xffffffff || size === 0xffffffff || localAt === 0xffffffff) {
      throw new FormFileError('파일이 너무 커서 읽을 수 없습니다.')
    }
    total += size
    if (total > MAX_UNPACKED) throw new FormFileError('파일이 너무 커서 읽을 수 없습니다.')

    const nameBytes = bytes.slice(at + 46, at + 46 + nameLength)
    if (localAt + 30 > bytes.length || view.getUint32(localAt, true) !== LOCAL_HEADER) throw new FormFileError(NOT_ZIP)
    const dataAt = localAt + 30 + view.getUint16(localAt + 26, true) + view.getUint16(localAt + 28, true)
    if (dataAt + packedSize > bytes.length) throw new FormFileError(NOT_ZIP)

    parts.push({
      name: decodeName(nameBytes, (flags & UTF8_NAMES) !== 0),
      nameBytes,
      method,
      flags,
      crc: view.getUint32(at + 16, true),
      size,
      time: view.getUint16(at + 12, true),
      date: view.getUint16(at + 14, true),
      madeBy: view.getUint16(at + 4, true),
      attributes: view.getUint32(at + 38, true),
      packed: bytes.slice(dataAt, dataAt + packedSize),
    })
    at += 46 + nameLength + extraLength + commentLength
  }
  return parts
}

/** 브라우저에 들어 있는 압축 기능으로 바이트를 압축하거나 푼다. */
async function through(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) {
  const piped = new Blob([bytes]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(piped).arrayBuffer())
}

/** zip 안의 파일 하나를 풀어 내용을 돌려준다. */
export async function unpack(part: ZipPart): Promise<Uint8Array<ArrayBuffer>> {
  let data: Uint8Array<ArrayBuffer>
  if (part.method === STORED) data = part.packed
  else if (part.method === DEFLATED) {
    try {
      data = await through(part.packed, new DecompressionStream('deflate-raw'))
    } catch {
      throw new FormFileError(NOT_ZIP)
    }
  } else throw new FormFileError('이 파일이 쓰는 압축 방식은 읽을 수 없습니다.')
  if (data.length !== part.size || crc32(data) !== part.crc) throw new FormFileError(NOT_ZIP)
  return data
}

/** zip 안의 글 파일 하나를 풀어 글로 돌려준다. 맨 앞의 BOM은 뗀다. */
export async function unpackText(part: ZipPart): Promise<string> {
  return new TextDecoder('utf-8').decode(await unpack(part))
}

/**
 * zip을 다시 묶는다. changed에 든 파일(경로 → 새 내용)만 새 내용으로 바꾸고, 나머지는 압축된 그대로 옮긴다.
 * 파일의 순서, 이름, 압축 방식은 그대로 둔다.
 */
export async function repackZip(parts: ZipPart[], changed: Map<string, Uint8Array<ArrayBuffer>>): Promise<Uint8Array<ArrayBuffer>> {
  const entries = await Promise.all(
    parts.map(async (part) => {
      const data = changed.get(part.name)
      if (data === undefined) return { part, packed: part.packed, crc: part.crc, size: part.size, method: part.method }
      const method = part.method === STORED ? STORED : DEFLATED
      const packed = method === STORED ? data : await through(data, new CompressionStream('deflate-raw'))
      return { part, packed, crc: crc32(data), size: data.length, method }
    }),
  )

  const bodySize = entries.reduce((sum, entry) => sum + 30 + entry.part.nameBytes.length + entry.packed.length, 0)
  const directorySize = entries.reduce((sum, entry) => sum + 46 + entry.part.nameBytes.length, 0)
  const bytes = new Uint8Array(new ArrayBuffer(bodySize + directorySize + 22))
  const view = new DataView(bytes.buffer)

  /** 본문 앞과 목록에 똑같이 적는 부분. 크기를 앞에 적으므로 "크기는 뒤에 있다"는 표시(8)는 지운다. */
  const describe = (at: number, entry: (typeof entries)[number]) => {
    view.setUint16(at, 20, true)
    view.setUint16(at + 2, entry.part.flags & UTF8_NAMES, true)
    view.setUint16(at + 4, entry.method, true)
    view.setUint16(at + 6, entry.part.time, true)
    view.setUint16(at + 8, entry.part.date, true)
    view.setUint32(at + 10, entry.crc, true)
    view.setUint32(at + 14, entry.packed.length, true)
    view.setUint32(at + 18, entry.size, true)
    view.setUint16(at + 22, entry.part.nameBytes.length, true)
    view.setUint16(at + 24, 0, true)
  }

  let at = 0
  const offsets: number[] = []
  for (const entry of entries) {
    offsets.push(at)
    view.setUint32(at, LOCAL_HEADER, true)
    describe(at + 4, entry)
    bytes.set(entry.part.nameBytes, at + 30)
    bytes.set(entry.packed, at + 30 + entry.part.nameBytes.length)
    at += 30 + entry.part.nameBytes.length + entry.packed.length
  }
  const directoryAt = at
  entries.forEach((entry, index) => {
    view.setUint32(at, CENTRAL_HEADER, true)
    view.setUint16(at + 4, entry.part.madeBy, true)
    describe(at + 6, entry)
    view.setUint16(at + 32, 0, true)
    view.setUint16(at + 34, 0, true)
    view.setUint16(at + 36, 0, true)
    view.setUint32(at + 38, entry.part.attributes, true)
    view.setUint32(at + 42, offsets[index], true)
    bytes.set(entry.part.nameBytes, at + 46)
    at += 46 + entry.part.nameBytes.length
  })
  view.setUint32(at, END_RECORD, true)
  view.setUint16(at + 8, entries.length, true)
  view.setUint16(at + 10, entries.length, true)
  view.setUint32(at + 12, at - directoryAt, true)
  view.setUint32(at + 16, directoryAt, true)
  return bytes
}
