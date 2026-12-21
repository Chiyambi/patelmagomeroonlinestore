export interface UploadValidationOptions {
  maxSizeBytes: number;
  allowedMimeTypes: string[];
}

export function validateUploadFile(file: File, options: UploadValidationOptions): { valid: boolean; error?: string } {
  if (!file) {
    return { valid: false, error: 'No file was selected.' };
  }

  if (file.size <= 0) {
    return { valid: false, error: 'The file is empty.' };
  }

  if (file.size > options.maxSizeBytes) {
    return {
      valid: false,
      error: `File is too large. Maximum size is ${Math.round(options.maxSizeBytes / (1024 * 1024))}MB.`,
    };
  }

  const normalizedMime = file.type?.toLowerCase() || '';
  const isAllowed = options.allowedMimeTypes.some((mime) => mime === normalizedMime);

  if (!isAllowed) {
    const names = options.allowedMimeTypes.map((mime) => FILE_KINDS[mime]?.label).filter(Boolean).join(', ');
    return {
      valid: false,
      error: `Unsupported file type. Please upload a ${names} file.`,
    };
  }

  return { valid: true };
}

/** What each allowed file type must start with, and the extension it is stored under. */
const FILE_KINDS: Record<string, { label: string; ext: string; matches: (b: Uint8Array) => boolean }> = {
  'image/jpeg': { label: 'JPG', ext: 'jpg', matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': {
    label: 'PNG',
    ext: 'png',
    matches: (b) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v),
  },
  'image/webp': {
    label: 'WEBP',
    ext: 'webp',
    // "RIFF" .... "WEBP"
    matches: (b) => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
      && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
  },
  'application/pdf': { label: 'PDF', ext: 'pdf', matches: (b) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 },
};

/**
 * Checks the file's actual content, not just its name or the type the browser
 * reports, and returns the safe extension to store it under. Renamed files
 * (an .html or .exe called "receipt.jpg") are rejected.
 */
export async function verifyFileSignature(file: File, allowedMimeTypes: string[]): Promise<{ valid: boolean; ext?: string; mime?: string; error?: string }> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  for (const mime of allowedMimeTypes) {
    const kind = FILE_KINDS[mime];
    if (kind?.matches(head)) return { valid: true, ext: kind.ext, mime };
  }
  return { valid: false, error: 'This file does not look like a real photo or PDF. Please choose another file.' };
}
