import { describe, expect, it } from 'vitest'
import { crc32, zipFiles } from './zip.ts'

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

/** zip 끝의 목록을 따라가며 파일을 다시 읽는다. zipFiles가 쓴 값이 서로 맞는지 보려고 둔다. */
function readZip(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const end = bytes.length - 22
  expect(view.getUint32(end, true)).toBe(0x06054b50)
  const count = view.getUint16(end + 10, true)
  const directorySize = view.getUint32(end + 12, true)
  let at = view.getUint32(end + 16, true)
  expect(at + directorySize).toBe(end)

  const files = []
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50)
    const crc = view.getUint32(at + 16, true)
    const size = view.getUint32(at + 24, true)
    const nameLength = view.getUint16(at + 28, true)
    const offset = view.getUint32(at + 42, true)
    const name = text(bytes.subarray(at + 46, at + 46 + nameLength))

    expect(view.getUint32(offset, true)).toBe(0x04034b50)
    expect(view.getUint16(offset + 8, true)).toBe(0) // 압축하지 않음
    expect(view.getUint32(offset + 14, true)).toBe(crc)
    expect(view.getUint32(offset + 18, true)).toBe(size)
    expect(text(bytes.subarray(offset + 30, offset + 30 + nameLength))).toBe(name)
    const data = bytes.subarray(offset + 30 + nameLength, offset + 30 + nameLength + size)
    expect(crc32(data)).toBe(crc)

    files.push({ name, text: text(data), date: view.getUint16(at + 14, true), time: view.getUint16(at + 12, true) })
    at += 46 + nameLength
  }
  expect(at).toBe(end)
  return files
}

describe('crc32', () => {
  it('알려진 검사값과 같다', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
    expect(crc32(new Uint8Array())).toBe(0)
  })
})

describe('zipFiles', () => {
  const files = [
    { name: 'manifest.json', text: '{"name":"apply-desk 자동입력"}' },
    { name: 'background.js', text: 'console.log(1)\n' },
    { name: '빈 파일.txt', text: '' },
  ]

  it('넣은 파일을 이름과 내용 그대로 다시 읽을 수 있다', () => {
    const read = readZip(zipFiles(files, new Date(2026, 11, 10, 9, 30, 20)))
    expect(read.map(({ name, text }) => ({ name, text }))).toEqual(files)
  })

  it('고친 시각을 zip의 날짜 형식으로 적는다', () => {
    const [first] = readZip(zipFiles(files, new Date(2026, 11, 10, 9, 30, 20)))
    expect(first.date).toBe(((2026 - 1980) << 9) | (12 << 5) | 10)
    expect(first.time).toBe((9 << 11) | (30 << 5) | 10)
  })

  it('글이 아닌 파일(그림)은 받은 내용 그대로 담는다', () => {
    const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255, 128])
    const bytes = zipFiles([{ name: 'icon.png', bytes: picture }, { name: 'a.txt', text: '가' }], new Date(2026, 11, 10))
    const at = 30 + 'icon.png'.length
    expect([...bytes.subarray(at, at + picture.length)]).toEqual([...picture])
    expect(readZip(bytes).map(({ name }) => name)).toEqual(['icon.png', 'a.txt'])
  })

  it('파일이 없어도 빈 zip이 된다', () => {
    const bytes = zipFiles([], new Date(2026, 11, 10))
    expect(bytes.length).toBe(22)
    expect(readZip(bytes)).toEqual([])
  })
})
