import { docToDocx } from './docBinary.ts'
import { readDocxPart, type FormPart } from './docxForm.ts'
import type { DocBlock, DocEdits, FormKind } from './formDoc.ts'
import { NO_STYLES, readHwpxPart, readHwpxStyles } from './hwpxForm.ts'
import { attribute, descendantsNamed, parseXml, XmlError } from './xml.ts'
import { FormFileError, readZip, repackZip, unpackText, type ZipPart } from './zipFile.ts'

/** 올린 양식 파일을 읽은 것 */
export interface FormFile {
  kind: FormKind
  /** 화면에 보여 줄 문단과 표 */
  blocks: DocBlock[]
  /** 고친 내용을 넣은 파일을 만든다. 원래 파일에서 고친 문단만 바뀐다. */
  save(edits: DocEdits): Promise<Uint8Array<ArrayBuffer>>
}

/** 이보다 큰 파일은 받지 않는다. 양식 파일은 보통 수십 KB에서 몇 MB다. */
export const MAX_FORM_FILE_BYTES = 20 * 1024 * 1024

/** 파일을 고르는 창에서 보여 줄 확장자 */
export const FORM_FILE_ACCEPT = '.docx,.hwpx,.doc'

const ONLY_THESE = 'docx, hwpx, doc 파일만 올릴 수 있습니다.'
const HWP = `옛 한글 파일(.hwp)은 읽을 수 없습니다. 한글에서 파일 > 다른 이름으로 저장하기를 눌러 파일 형식을 "한글 표준 문서 (*.hwpx)"로 바꿔 저장한 뒤 올려 주세요.`
const DOC = '이 .doc 파일은 읽을 수 없습니다. Word에서 다른 이름으로 저장을 눌러 파일 형식을 "Word 문서 (*.docx)"로 바꿔 저장한 뒤 올려 주세요.'
const LOCKED = '암호가 걸린 파일은 읽을 수 없습니다. 암호를 풀어 다시 저장한 뒤 올려 주세요.'
const BROKEN = '양식 파일을 읽을 수 없습니다. 파일이 깨졌거나 docx, hwpx, doc 파일이 아닙니다.'

const startsWith = (bytes: Uint8Array, magic: number[]) => magic.every((byte, at) => bytes[at] === byte)
const extension = (name: string) => /\.([^.]+)$/.exec(name)?.[1].toLowerCase() ?? ''

/** 내려받을 때 붙이는 파일 이름. 원래 파일과 헷갈리지 않게 이름 뒤에 "-채움"을 붙인다. */
export function filledName(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot <= 0 ? `${name}-채움` : `${name.slice(0, dot)}-채움${name.slice(dot)}`
}

/** 파일 종류에 맞는 MIME 형식 */
export const formFileType = (kind: FormKind) =>
  kind === 'docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/hwp+zip'

/** docx에서 본문이 든 파일의 경로. 보통 word/document.xml이다. */
async function docxMainPart(parts: Map<string, ZipPart>): Promise<string | undefined> {
  const rels = parts.get('_rels/.rels')
  if (rels !== undefined) {
    const doc = parseXml(await unpackText(rels))
    for (const relation of descendantsNamed(doc.root, 'Relationship')) {
      if (attribute(doc, relation, 'Type')?.endsWith('/officeDocument') !== true) continue
      const target = attribute(doc, relation, 'Target')?.replace(/^\//, '')
      if (target !== undefined && parts.has(target)) return target
    }
  }
  return parts.has('word/document.xml') ? 'word/document.xml' : undefined
}

/** 옛 방식의 파일(파일 안에 작은 파일 시스템이 든 것)인지 본다. doc, hwp, 암호를 건 docx가 이렇다. */
const isOldContainer = (bytes: Uint8Array) => startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])

/**
 * 올린 파일이 옛 Word 파일(.doc)이면 docx로 바꿔 돌려준다. 이름의 확장자도 .docx로 바꾼다. 아니면 null.
 * 글과 표의 짜임은 옮기지만 그림, 글꼴, 선의 모양 같은 꾸밈은 옮기지 못한다(docBinary.ts).
 * 읽을 수 없는 doc이면 사용자에게 보여 줄 말을 담은 FormFileError를 던진다.
 */
export function convertOldWord(name: string, bytes: Uint8Array<ArrayBuffer>): { name: string; bytes: Uint8Array<ArrayBuffer> } | null {
  if (!isOldContainer(bytes) || extension(name) !== 'doc') return null
  if (bytes.length > MAX_FORM_FILE_BYTES) throw new FormFileError('20MB보다 큰 파일은 올릴 수 없습니다.')
  return { name: `${name.slice(0, name.lastIndexOf('.'))}.docx`, bytes: docToDocx(bytes) }
}

/**
 * 올린 양식 파일을 읽는다. docx와 hwpx를 읽고, 옛 Word 파일(.doc)은 docx로 바꿔 읽는다.
 * 읽지 못하는 파일이면 사용자에게 보여 줄 말을 담은 FormFileError를 던진다.
 */
export async function openFormFile(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<FormFile> {
  if (bytes.length === 0) throw new FormFileError('빈 파일입니다.')
  if (bytes.length > MAX_FORM_FILE_BYTES) throw new FormFileError('20MB보다 큰 파일은 올릴 수 없습니다.')

  const ext = extension(name)
  if (isOldContainer(bytes)) {
    // 옛 Word 파일은 docx로 바꿔 읽는다. 내려받는 파일도 docx다.
    const converted = convertOldWord(name, bytes)
    if (converted !== null) return openFormFile(converted.name, converted.bytes)
    // 옛 한글 파일이거나, 암호를 건 docx다.
    throw new FormFileError(ext === 'hwp' ? HWP : ext === 'docx' || ext === 'hwpx' ? LOCKED : ONLY_THESE)
  }
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) {
    throw new FormFileError(`PDF 파일은 채울 수 없습니다. ${ONLY_THESE}`)
  }
  if (!startsWith(bytes, [0x50, 0x4b])) throw new FormFileError(ext === 'hwp' ? HWP : ext === 'doc' ? DOC : ONLY_THESE)

  try {
    const parts = readZip(bytes)
    const byName = new Map(parts.map((part) => [part.name, part]))
    const sections = parts
      .map((part) => ({ part, number: /^Contents\/section(\d+)\.xml$/.exec(part.name)?.[1] }))
      .filter((one): one is { part: ZipPart; number: string } => one.number !== undefined)
      .sort((a, b) => Number(a.number) - Number(b.number))

    let kind: FormKind
    let read: Array<{ name: string; part: FormPart }>
    if (sections.length > 0) {
      const manifest = byName.get('META-INF/manifest.xml')
      if (manifest !== undefined && (await unpackText(manifest)).includes('encryption-data')) throw new FormFileError(LOCKED)
      const header = byName.get('Contents/header.xml')
      const styles = header === undefined ? NO_STYLES : readHwpxStyles(await unpackText(header))
      kind = 'hwpx'
      read = await Promise.all(
        sections.map(async ({ part }, index) => ({ name: part.name, part: readHwpxPart(await unpackText(part), index, styles) })),
      )
    } else {
      const main = await docxMainPart(byName)
      if (main === undefined) throw new FormFileError(ONLY_THESE)
      kind = 'docx'
      read = [{ name: main, part: readDocxPart(await unpackText(byName.get(main)!), 0) }]
    }

    return {
      kind,
      blocks: read.flatMap((one) => one.part.blocks),
      async save(edits) {
        // 줄바꿈은 \n 하나로 맞춘다.
        const clean = Object.fromEntries(Object.entries(edits).map(([key, text]) => [key, text.replace(/\r\n?/g, '\n')]))
        const changed = new Map<string, Uint8Array<ArrayBuffer>>()
        for (const one of read) {
          const written = one.part.write(clean)
          if (written !== undefined) changed.set(one.name, new TextEncoder().encode(written))
        }
        return repackZip(parts, changed)
      },
    }
  } catch (error) {
    if (error instanceof FormFileError) throw error
    if (error instanceof XmlError) throw new FormFileError(BROKEN)
    throw error
  }
}
