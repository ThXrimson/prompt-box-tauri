export type ApiErrorCode =
  | 'EXISTS'
  | 'NOT_FOUND'
  | 'INVALID_PARAM'
  | 'STORE_ERROR'
  | 'INVALID_DATA_DIR'
  | 'TRANSLATE_TIMEOUT'
  | 'TRANSLATE_SERVICE_ERROR'
  | 'TRANSLATE_NETWORK_ERROR'
  | 'TRANSLATE_PARSE_ERROR'

export class ApiError extends Error {
  readonly code: ApiErrorCode

  constructor(code: ApiErrorCode, message: string) {
    super(message)
    this.name = 'ApiError'
    this.code = code
  }

  static from(error: unknown): ApiError {
    if (error instanceof ApiError) {
      return error
    }
    if (typeof error === 'string') {
      const parsed = tryParse(error)
      if (parsed) {
        return parsed
      }
      return new ApiError('STORE_ERROR', error)
    }
    if (error && typeof error === 'object') {
      const candidate = error as { code?: unknown; message?: unknown }
      if (typeof candidate.code === 'string') {
        return new ApiError(
          candidate.code as ApiErrorCode,
          typeof candidate.message === 'string' ? candidate.message : candidate.code,
        )
      }
      if (error instanceof Error) {
        return new ApiError('STORE_ERROR', error.message)
      }
    }
    return new ApiError('STORE_ERROR', '操作失败')
  }
}

function tryParse(value: string): ApiError | null {
  const trimmed = value.trim()
  if (!trimmed.startsWith('{')) {
    return null
  }
  try {
    const parsed = JSON.parse(trimmed) as { code?: unknown; message?: unknown }
    if (typeof parsed.code === 'string') {
      return new ApiError(
        parsed.code as ApiErrorCode,
        typeof parsed.message === 'string' ? parsed.message : parsed.code,
      )
    }
  } catch {
    return null
  }
  return null
}

export function isCode(error: unknown, code: ApiErrorCode): boolean {
  return error instanceof ApiError && error.code === code
}

export function errorMessage(error: unknown): string {
  return ApiError.from(error).message
}
