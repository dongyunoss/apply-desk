import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildAutofillEntries } from './profileEntries.ts'
import { allParas, fillDoc, paraText } from './formDoc.ts'
import { filledName, MAX_FORM_FILE_BYTES, openFormFile } from './formFile.ts'
import type { ProfileItem } from '../profile/profile.ts'
import { zipFiles } from './zip.ts'
import { readZip, unpack } from './zipFile.ts'

/** 앱이 "예시 양식"으로 내주는 파일. docx는 python-docx로, hwpx는 python-hwpx로 만든 것이다. */
const sample = (name: string) => new Uint8Array(readFileSync(new URL(`../../public/samples/${name}`, import.meta.url)))
const zip = (files: Record<string, string>) =>
  zipFiles(Object.entries(files).map(([name, text]) => ({ name, text })), new Date(2026, 11, 10))
const bytesOf = (...bytes: number[]) => new Uint8Array(new ArrayBuffer(64)).map((_, at) => bytes[at] ?? 0)

const profile: ProfileItem[] = [
  { id: 'name', label: '성명', type: 'short', value: '홍길동' },
  { id: 'phone', label: '연락처', type: 'short', value: '010-0000-0000' },
  { id: 'email', label: '이메일', type: 'short', value: 'gildong@example.com' },
  { id: 'school', label: '학교', type: 'short', value: '가상대학교' },
  { id: 'major', label: '전공', type: 'short', value: '경영학과' },
  { id: 'why', label: '지원 동기', type: 'long', value: '첫 줄입니다.\r\n둘째 줄 <b> & 끝' },
]

describe.each(['sample-form.docx', 'sample-form.hwpx'])('openFormFile: %s', (name) => {
  it('예시 양식을 읽어 문단과 표로 보여 준다', async () => {
    const file = await openFormFile(name, sample(name))
    expect(file.kind).toBe(name.split('.')[1])
    expect(file.blocks.filter((block) => block.kind === 'table')).toHaveLength(3)
    const texts = allParas(file.blocks).map((para) => para.text)
    expect(texts.slice(0, 2)).toEqual(['입 사 지 원 서', '가상상사 2027년 상반기 인턴 채용'])
    expect(texts).toEqual(expect.arrayContaining(['성 명', 'E-mail', '학교명', '지원 동기', '사 진']))
    expect(allParas(file.blocks).every((para) => para.editable)).toBe(true)
  })

  it('내 정보를 채워 저장하면, 다시 읽었을 때 채운 글이 제자리에 있다', async () => {
    const file = await openFormFile(name, sample(name))
    const { edits, filled } = fillDoc(file.blocks, buildAutofillEntries(profile), {})
    expect(filled.map((one) => one.label)).toEqual(['성명', '연락처', '이메일', '학교', '전공', '지원 동기'])

    const again = await openFormFile(name, await file.save(edits))
    const before = allParas(file.blocks)
    const after = allParas(again.blocks)
    expect(after.map((para) => para.key)).toEqual(before.map((para) => para.key))
    // 줄바꿈은 \n 하나로 맞춰 적힌다.
    expect(after.map((para) => para.text)).toEqual(before.map((para) => paraText(para, edits).replace(/\r\n/g, '\n')))
    expect(after.find((para) => para.text.startsWith('첫 줄입니다.'))?.text).toBe('첫 줄입니다.\n둘째 줄 <b> & 끝')
    // 채운 칸은 다시 올려도 빈 칸이 아니어서 또 채우지 않는다.
    expect(fillDoc(again.blocks, buildAutofillEntries(profile), {}).filled).toEqual([])
  })

  it('본문이 든 파일 하나만 바뀌고, 다른 파일은 압축된 바이트까지 그대로다', async () => {
    const file = await openFormFile(name, sample(name))
    const { edits } = fillDoc(file.blocks, buildAutofillEntries(profile), {})
    const before = readZip(sample(name))
    const after = readZip(await file.save(edits))
    const main = name.endsWith('docx') ? 'word/document.xml' : 'Contents/section0.xml'

    expect(after.map((part) => [part.name, part.method])).toEqual(before.map((part) => [part.name, part.method]))
    expect(after.filter((part, at) => part.crc !== before[at].crc).map((part) => part.name)).toEqual([main])
    for (const [at, part] of after.entries()) {
      if (part.name !== main) expect(part.packed).toEqual(before[at].packed)
      await unpack(part)
    }
  })

  it('고친 것이 없으면 내용이 같은 파일이 나온다', async () => {
    const file = await openFormFile(name, sample(name))
    const before = readZip(sample(name))
    const after = readZip(await file.save({}))
    expect(after.map((part) => [part.name, part.crc, part.size])).toEqual(before.map((part) => [part.name, part.crc, part.size]))
  })
})

describe('openFormFile: 읽지 못하는 파일', () => {
  it('옛 hwp 파일과 읽을 수 없는 doc 파일은 새 형식으로 저장해 올리라고 알린다', async () => {
    const old = bytesOf(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)
    await expect(openFormFile('지원서.hwp', old)).rejects.toThrow('hwpx')
    await expect(openFormFile('지원서.HWP', old)).rejects.toThrow('다른 이름으로 저장하기')
    await expect(openFormFile('지원서.doc', old)).rejects.toThrow('docx')
    await expect(openFormFile('지원서.docx', old)).rejects.toThrow('암호')
    await expect(openFormFile('지원서.xls', old)).rejects.toThrow('docx, hwpx, doc 파일만')
  })

  it('PDF, 엑셀, 그 밖의 파일은 받지 않는다', async () => {
    await expect(openFormFile('지원서.pdf', bytesOf(0x25, 0x50, 0x44, 0x46, 0x2d))).rejects.toThrow('PDF')
    await expect(openFormFile('지원서.xlsx', zip({ 'xl/workbook.xml': '<workbook/>' }))).rejects.toThrow('docx, hwpx, doc 파일만')
    await expect(openFormFile('메모.txt', new TextEncoder().encode('그냥 글'))).rejects.toThrow('docx, hwpx, doc 파일만')
    await expect(openFormFile('빈 파일.docx', new Uint8Array(new ArrayBuffer(0)))).rejects.toThrow('빈 파일')
  })

  it('깨진 파일, 암호가 걸린 hwpx, 너무 큰 파일을 알린다', async () => {
    await expect(openFormFile('a.docx', zip({ 'word/document.xml': '<w:document><w:body>' }))).rejects.toThrow('읽을 수 없습니다')
    await expect(openFormFile('a.docx', sample('sample-form.docx').slice(0, 5000))).rejects.toThrow('읽을 수 없습니다')
    await expect(
      openFormFile('a.hwpx', zip({ 'Contents/section0.xml': '암호문', 'META-INF/manifest.xml': '<odf:manifest><odf:file-entry><odf:encryption-data/></odf:file-entry></odf:manifest>' })),
    ).rejects.toThrow('암호')
    await expect(openFormFile('a.docx', new Uint8Array(new ArrayBuffer(MAX_FORM_FILE_BYTES + 1)))).rejects.toThrow('20MB')
  })
})

describe('openFormFile: 파일 안의 자리', () => {
  it('docx의 본문 파일 이름이 다르면 관계 파일에서 찾는다', async () => {
    const file = await openFormFile(
      'a.docx',
      zip({
        '_rels/.rels':
          '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="/word/document2.xml"/></Relationships>',
        'word/document2.xml': '<w:document><w:body><w:p><w:r><w:t>다른 이름</w:t></w:r></w:p></w:body></w:document>',
      }),
    )
    expect(allParas(file.blocks).map((para) => para.text)).toEqual(['다른 이름'])
  })

  it('hwpx의 구역 파일을 번호 순서로 이어 읽고, 고친 구역만 다시 쓴다', async () => {
    const section = (text: string) => `<hs:sec><hp:p id="0" paraPrIDRef="0"><hp:run charPrIDRef="0"><hp:t>${text}</hp:t></hp:run></hp:p></hs:sec>`
    const bytes = zip({ mimetype: 'application/hwp+zip', 'Contents/section10.xml': section('셋째'), 'Contents/section2.xml': section('둘째'), 'Contents/section0.xml': section('첫째') })
    const file = await openFormFile('a.hwpx', bytes)
    expect(allParas(file.blocks).map((para) => [para.key, para.text])).toEqual([['0:0', '첫째'], ['1:0', '둘째'], ['2:0', '셋째']])

    const saved = readZip(await file.save({ '1:0': '고친 둘째' }))
    const before = readZip(bytes)
    expect(saved.filter((part, at) => part.crc !== before[at].crc).map((part) => part.name)).toEqual(['Contents/section2.xml'])
    expect(saved[0]).toMatchObject({ name: 'mimetype', method: 0 })
  })
})

describe('filledName', () => {
  it('확장자 앞에 "-채움"을 붙인다', () => {
    expect(filledName('입사지원서.docx')).toBe('입사지원서-채움.docx')
    expect(filledName('2027 상반기.지원서.hwpx')).toBe('2027 상반기.지원서-채움.hwpx')
    expect(filledName('이름만')).toBe('이름만-채움')
  })
})
