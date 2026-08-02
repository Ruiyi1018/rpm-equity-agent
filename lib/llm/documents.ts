import { createReadStream } from 'node:fs'
import { complete, LlmError, modelFor, providerRegion } from './provider'
import OpenAI from 'openai'

/**
 * Reading uploaded documents.
 *
 * Delegated to qwen-long's Files API rather than a local PDF/DOCX parser: it
 * accepts PDF, DOCX, XLSX, TXT, MD and CSV natively (≤150 MB) and has a 10M
 * token context, which removes an entire class of parsing bugs.
 *
 * The trade-off is real and is surfaced to the user, not buried: the file leaves
 * this machine and is processed by Alibaba Cloud in the configured region. The
 * route handler requires explicit per-run consent, and `ALLOW_DOCUMENT_UPLOAD`
 * can disable the path entirely.
 *
 * `DocumentIngestor` is an interface so a local-parsing implementation can be
 * substituted later without touching the pipeline.
 */

export type UploadedDocument = {
  /** Provider file id, referenced in a system message as `fileid://{id}`. */
  providerFileId: string
  filename: string
  byteSize: number
}

export type DocumentIngestor = {
  upload(input: { filename: string; data: Blob | Buffer }): Promise<UploadedDocument>
  /** Prompts a long-context model over the uploaded files. */
  ask(fileIds: string[], system: string, user: string): Promise<string>
  remove(providerFileId: string): Promise<void>
}

export function documentUploadEnabled(): boolean {
  return process.env.ALLOW_DOCUMENT_UPLOAD_TO_LLM !== 'false'
}

/** Where uploaded files are processed, named explicitly in the consent notice. */
export function processingRegionLabel(): string {
  switch (providerRegion()) {
    case 'china':
      return 'Alibaba Cloud (mainland China — Beijing)'
    case 'singapore':
      return 'Alibaba Cloud (Singapore)'
    default:
      return 'the configured model provider'
  }
}

/** Formats accepted by the provider's extraction endpoint. */
export const ACCEPTED_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.doc',
  '.txt',
  '.md',
  '.csv',
  '.xlsx',
] as const

/** Provider limit is 150 MB; capped lower since these are text documents. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024

export function validateUpload(filename: string, byteSize: number): string | null {
  const lower = filename.toLowerCase()
  if (!ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return `Unsupported file type. Accepted: ${ACCEPTED_EXTENSIONS.join(', ')}`
  }
  if (byteSize > MAX_FILE_BYTES) {
    return `File is too large (${(byteSize / 1024 / 1024).toFixed(1)} MB; limit ${
      MAX_FILE_BYTES / 1024 / 1024
    } MB)`
  }
  if (byteSize === 0) return 'File is empty'
  return null
}

function client(): OpenAI {
  const apiKey = process.env.DASHSCOPE_API_KEY
  if (!apiKey) throw new LlmError('DASHSCOPE_API_KEY is not set', 'config')
  return new OpenAI({
    apiKey,
    baseURL:
      process.env.DASHSCOPE_BASE_URL ?? 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    maxRetries: 1,
    timeout: 300_000,
  })
}

export const qwenLongIngestor: DocumentIngestor = {
  async upload({ filename, data }) {
    if (!documentUploadEnabled()) {
      throw new LlmError('Document upload is disabled by configuration', 'config')
    }

    const file =
      data instanceof Blob
        ? new File([data], filename)
        : new File([new Uint8Array(data)], filename)

    const uploaded = await client().files.create({
      file,
      /** Provider-specific purpose for text extraction, not fine-tuning. */
      purpose: 'file-extract' as 'assistants',
    })

    return {
      providerFileId: uploaded.id,
      filename,
      byteSize: uploaded.bytes ?? (data instanceof Blob ? data.size : data.byteLength),
    }
  },

  async ask(fileIds, system, user) {
    if (fileIds.length === 0) throw new LlmError('No documents to read', 'config')

    /**
     * Files are referenced through system messages, one id per message. The
     * instruction follows as a separate system message so the provider does not
     * treat it as part of a file reference.
     */
    const result = await complete(
      [
        ...fileIds.map((id) => ({ role: 'system' as const, content: `fileid://${id}` })),
        { role: 'system' as const, content: system },
        { role: 'user' as const, content: user },
      ],
      { role: 'document', json: true },
    )
    return result.text
  },

  async remove(providerFileId) {
    try {
      await client().files.delete(providerFileId)
    } catch {
      /**
       * Best-effort cleanup. A file left behind costs storage quota but must not
       * fail the run, and the caller has already got what it needed.
       */
    }
  },
}

/** Reads a local path — used by scripts and tests, not by the web request path. */
export async function uploadFromPath(
  path: string,
  filename: string,
): Promise<UploadedDocument> {
  const uploaded = await client().files.create({
    file: createReadStream(path) as unknown as File,
    purpose: 'file-extract' as 'assistants',
  })
  return {
    providerFileId: uploaded.id,
    filename,
    byteSize: uploaded.bytes ?? 0,
  }
}

export { modelFor }
