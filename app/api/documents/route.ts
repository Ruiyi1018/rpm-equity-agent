import {
  documentUploadEnabled,
  MAX_FILE_BYTES,
  processingRegionLabel,
  qwenLongIngestor,
  validateUpload,
} from '@/lib/llm/documents'
import { isConfigured } from '@/lib/llm/provider'

/**
 * Uploads a document for text extraction.
 *
 * The file is sent to the model provider, so the response echoes back where it
 * was processed — the UI shows that verbatim rather than paraphrasing it.
 */

export const runtime = 'nodejs'
export const maxDuration = 120

export async function GET() {
  /** Lets the form show the consent notice with the correct region before upload. */
  return Response.json({
    enabled: documentUploadEnabled() && isConfigured(),
    region: processingRegionLabel(),
    maxBytes: MAX_FILE_BYTES,
  })
}

export async function POST(request: Request) {
  if (!isConfigured()) {
    return Response.json({ error: 'NOT_CONFIGURED' }, { status: 503 })
  }
  if (!documentUploadEnabled()) {
    return Response.json(
      {
        error: 'UPLOAD_DISABLED',
        message: 'Document upload is disabled by configuration.',
      },
      { status: 403 },
    )
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return Response.json({ error: 'INVALID_FORM_DATA' }, { status: 400 })
  }

  const consent = formData.get('consent')
  if (consent !== 'true') {
    return Response.json(
      {
        error: 'CONSENT_REQUIRED',
        message: `Uploading sends this file to ${processingRegionLabel()} for text extraction.`,
      },
      { status: 400 },
    )
  }

  const file = formData.get('file')
  if (!(file instanceof File)) {
    return Response.json({ error: 'NO_FILE' }, { status: 400 })
  }

  const problem = validateUpload(file.name, file.size)
  if (problem) {
    return Response.json({ error: 'INVALID_FILE', message: problem }, { status: 400 })
  }

  try {
    const uploaded = await qwenLongIngestor.upload({
      filename: file.name,
      data: file,
    })
    return Response.json({
      providerFileId: uploaded.providerFileId,
      filename: uploaded.filename,
      byteSize: uploaded.byteSize,
      processedAt: processingRegionLabel(),
    })
  } catch (error) {
    return Response.json(
      {
        error: 'UPLOAD_FAILED',
        message: error instanceof Error ? error.message : 'Upload failed',
      },
      { status: 502 },
    )
  }
}
