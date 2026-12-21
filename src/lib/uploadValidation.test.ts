import test from 'node:test';
import assert from 'node:assert/strict';
import { validateUploadFile } from './uploadValidation';

test('accepts a supported image under the size limit', () => {
  const file = new File(['ok'], 'receipt.jpg', { type: 'image/jpeg' });
  const result = validateUploadFile(file, { maxSizeBytes: 5 * 1024 * 1024, allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] });

  assert.equal(result.valid, true);
  assert.equal(result.error, undefined);
});

test('rejects unsupported file types', () => {
  const file = new File(['bad'], 'archive.exe', { type: 'application/x-msdownload' });
  const result = validateUploadFile(file, { maxSizeBytes: 5 * 1024 * 1024, allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] });

  assert.equal(result.valid, false);
  assert.match(result.error ?? '', /Unsupported file type/i);
});

test('rejects files that exceed the size limit', () => {
  const payload = new Uint8Array(6 * 1024 * 1024).fill(1);
  const file = new File([payload], 'large.png', { type: 'image/png' });
  const result = validateUploadFile(file, { maxSizeBytes: 5 * 1024 * 1024, allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] });

  assert.equal(result.valid, false);
  assert.match(result.error ?? '', /too large/i);
});
