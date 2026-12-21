import { createClient } from '@supabase/supabase-js';
import { validateUploadFile } from './uploadValidation';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const PRODUCT_STORAGE_BUCKET = import.meta.env.VITE_PRODUCT_IMAGES_BUCKET || 'product-images';
const PAYMENT_STORAGE_BUCKET = import.meta.env.VITE_PAYMENT_PROOFS_BUCKET || 'payment-proofs';

const SUPPORTED_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.warn('Supabase environment variables are missing. The app will rely on runtime configuration from the hosting environment.');
}

export const supabase = createClient(SUPABASE_URL || 'https://placeholder.supabase.co', SUPABASE_ANON_KEY || 'placeholder-anon-key');

export async function uploadProductImages(files: File[]): Promise<{ imageUrl: string; galleryUrls: string[] }> {
  if (!files.length) {
    return { imageUrl: '', galleryUrls: [] };
  }

  for (const file of files) {
    const validation = validateUploadFile(file, {
      maxSizeBytes: MAX_UPLOAD_SIZE_BYTES,
      allowedMimeTypes: SUPPORTED_UPLOAD_TYPES,
    });
    if (!validation.valid) {
      throw new Error(validation.error);
    }
  }

  const uploadedUrls = await Promise.all(
    files.map(async (file) => {
      const safeName = file.name.replace(/\s+/g, '-').replace(/[^a-zA-Z0-9._-]/g, '');
      const objectName = `products/${Date.now()}-${Math.random().toString(36).slice(2)}-${safeName}`;

      const { error } = await supabase.storage
        .from(PRODUCT_STORAGE_BUCKET)
        .upload(objectName, file, {
          upsert: true,
          contentType: file.type || 'application/octet-stream',
        });

      if (error) {
        throw new Error(`Failed to upload product image '${file.name}': ${error.message}`);
      }

      const { data } = supabase.storage.from(PRODUCT_STORAGE_BUCKET).getPublicUrl(objectName);
      return data.publicUrl;
    })
  );

  return {
    imageUrl: uploadedUrls[0] || '',
    galleryUrls: uploadedUrls,
  };
}

export async function uploadPaymentProofFile(file: File): Promise<string> {
  const validation = validateUploadFile(file, {
    maxSizeBytes: MAX_UPLOAD_SIZE_BYTES,
    allowedMimeTypes: SUPPORTED_UPLOAD_TYPES,
  });
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const safeName = file.name.replace(/\s+/g, '-').replace(/[^a-zA-Z0-9._-]/g, '');
  const objectName = `payments/${Date.now()}-${Math.random().toString(36).slice(2)}-${safeName}`;

  const { error } = await supabase.storage.from(PAYMENT_STORAGE_BUCKET).upload(objectName, file, {
    // Object names are unique, so no overwrite is needed (and the public may not update objects).
    upsert: false,
    contentType: file.type || 'application/octet-stream',
  });

  if (error) {
    throw new Error(`Failed to upload payment proof '${file.name}': ${error.message}`);
  }

  const { data } = supabase.storage.from(PAYMENT_STORAGE_BUCKET).getPublicUrl(objectName);
  return data.publicUrl;
}

export async function decrementProductStock(productId: string, qty: number): Promise<boolean> {
  const { data, error } = await supabase.rpc('decrement_stock', {
    p_product_id: productId,
    p_qty: qty,
  });

  if (error) {
    throw new Error(error.message || 'Failed to decrement stock.');
  }

  return Boolean(data);
}

export async function restoreProductStock(productId: string, qty: number): Promise<boolean> {
  const { data, error } = await supabase.rpc('restore_stock', {
    p_product_id: productId,
    p_qty: qty,
  });

  if (error) {
    throw new Error(error.message || 'Failed to restore stock.');
  }

  return Boolean(data);
}

// Helper function to test connection status
export async function checkSupabaseConnection(): Promise<{ success: boolean; message: string }> {
  try {
    const { error } = await supabase.from('products').select('id').limit(1);
    if (error && error.code !== 'PGRST116') {
      // Table might not exist yet or permissions issue
      return {
        success: true,
        message: `Connected to Supabase (${SUPABASE_URL}). Table 'products' query: ${error.message}`,
      };
    }
    return {
      success: true,
      message: `Successfully connected to Supabase database!`,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err.message || 'Failed to connect to Supabase',
    };
  }
}
