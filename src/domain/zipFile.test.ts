import { describe, expect, it } from 'vitest'
import { crc32, zipFiles } from './zip.ts'
import { FormFileError, readZip, repackZip, unpack, unpackText, type ZipPart } from './zipFile.ts'

const encode = (text: string) => new TextEncoder().encode(text)

async function deflate(bytes: Uint8Array<ArrayBuffer>) {
  const piped = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(piped).arrayBuffer())
}

const FILES = [
  { name: 'mimetype', text: 'application/hwp+zip' },
  { name: 'Contents/section0.xml', text: `<sec>${'가나다라마바사 '.repeat(200)}</sec>` },
  { name: '한글 이름.txt', text: '' },
]

/** hwpx처럼 첫 파일은 그대로 담고 나머지는 압축한 zip을 만든다. */
async function mixedZip() {
  const parts = await Promise.all(
    readZip(zipFiles(FILES, new Date(2026, 11, 10, 9, 30, 0))).map(
      async (part, index): Promise<ZipPart> => (index === 0 ? part : { ...part, method: 8, packed: await deflate(part.packed) }),
    ),
  )
  return repackZip(parts, new Map())
}

describe('readZip', () => {
  it('zip에 든 파일을 순서대로 읽는다', async () => {
    const parts = readZip(zipFiles(FILES, new Date(2026, 11, 10)))
    expect(parts.map((part) => part.name)).toEqual(FILES.map((file) => file.name))
    expect(await Promise.all(parts.map(unpackText))).toEqual(FILES.map((file) => file.text))
  })

  it('압축된 파일을 풀고, 풀어 낸 내용이 적힌 검사값과 맞는지 본다', async () => {
    const parts = readZip(await mixedZip())
    expect(parts.map((part) => part.method)).toEqual([0, 8, 8])
    expect(parts[1].packed.length).toBeLessThan(parts[1].size)
    expect(await unpackText(parts[1])).toBe(FILES[1].text)

    await expect(unpack({ ...parts[1], crc: parts[1].crc ^ 1 })).rejects.toThrow(FormFileError)
    await expect(unpack({ ...parts[1], packed: parts[1].packed.slice(0, 20) })).rejects.toThrow(FormFileError)
    await expect(unpack({ ...parts[1], method: 12 })).rejects.toThrow('압축 방식')
  })

  it('zip이 아니거나 잘린 파일은 읽지 않는다', async () => {
    const bytes = await mixedZip()
    expect(() => readZip(encode('zip이 아닌 글'))).toThrow(FormFileError)
    expect(() => readZip(new Uint8Array(new ArrayBuffer(0)))).toThrow(FormFileError)
    expect(() => readZip(bytes.slice(0, bytes.length - 30))).toThrow(FormFileError)
    expect(() => readZip(bytes.slice(40))).toThrow(FormFileError)
  })

  it('암호가 걸린 zip은 암호를 풀라고 알린다', () => {
    const bytes = zipFiles(FILES, new Date(2026, 11, 10))
    const view = new DataView(bytes.buffer)
    const directoryAt = view.getUint32(bytes.length - 22 + 16, true)
    view.setUint16(directoryAt + 8, view.getUint16(directoryAt + 8, true) | 1, true)
    expect(() => readZip(bytes)).toThrow('암호')
  })
})

describe('repackZip', () => {
  it('고친 파일만 새 내용이 되고, 나머지는 압축된 바이트까지 그대로다', async () => {
    const before = readZip(await mixedZip())
    const text = `<sec>${'고친 내용 '.repeat(300)}</sec>`
    const after = readZip(await repackZip(before, new Map([['Contents/section0.xml', encode(text)]])))

    expect(after.map((part) => part.name)).toEqual(before.map((part) => part.name))
    expect(after.map((part) => part.method)).toEqual([0, 8, 8])
    expect(await unpackText(after[1])).toBe(text)
    expect(after[1].crc).toBe(crc32(encode(text)))
    expect(after[1].packed.length).toBeLessThan(encode(text).length)
    for (const index of [0, 2]) expect(after[index]).toEqual(before[index])
    expect([after[1].time, after[1].date]).toEqual([before[1].time, before[1].date])
  })

  it('그대로 담겨 있던 파일은 고쳐도 그대로 담는다', async () => {
    const before = readZip(await mixedZip())
    const after = readZip(await repackZip(before, new Map([['mimetype', encode('application/x-test')]])))
    expect(after[0].method).toBe(0)
    expect(after[0].packed).toEqual(encode('application/x-test'))
    expect(await unpackText(after[1])).toBe(FILES[1].text)
  })

  it('고친 것이 없으면 읽은 내용 그대로 다시 묶인다', async () => {
    const bytes = await mixedZip()
    expect(await repackZip(readZip(bytes), new Map())).toEqual(bytes)
  })
})
