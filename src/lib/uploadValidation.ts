export interface UploadValidationOptions {
  maxSizeBytes: number;
  allowedMimeTypes: string[];
}

export function validateUploadFile(file: File, options: UploadValidationOptions): { valid: boolean; error?: string } {
  if (!file) {
    return { valid: false, error: 'No file was selected.' };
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
    return {
      valid: false,
      error: 'Unsupported file type. Please upload a JPG, PNG, WEBP, or PDF file.',
    };
  }

  return { valid: true };
}
