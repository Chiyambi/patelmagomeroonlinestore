import { createClient } from '@supabase/supabase-js';
import { validateUploadFile, verifyFileSignature } from './uploadValidation';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const PRODUCT_STORAGE_BUCKET = import.meta.env.VITE_PRODUCT_IMAGES_BUCKET || 'product-images';
const PAYMENT_STORAGE_BUCKET = import.meta.env.VITE_PAYMENT_PROOFS_BUCKET || 'payment-proofs';

const PRODUCT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PAYMENT_PROOF_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.warn('Supabase environment variables are missing. The app will rely on runtime configuration from the hosting environment.');
}

export const supabase = createClient(SUPABASE_URL || 'https://placeholder.supabase.co', SUPABASE_ANON_KEY || 'placeholder-anon-key');

/** Validates a file by size, declared type and actual content; returns a random, safe object name. */
async function safeObjectName(file: File, folder: string, allowedTypes: string[]): Promise<{ name: string; mime: string }> {
  const validation = validateUploadFile(file, { maxSizeBytes: MAX_UPLOAD_SIZE_BYTES, allowedMimeTypes: allowedTypes });
  if (!validation.valid) throw new Error(validation.error);
  const signature = await verifyFileSignature(file, allowedTypes);
  if (!signature.valid || !signature.ext || !signature.mime) throw new Error(signature.error);
  // The original file name is never used, so it cannot carry paths or scripts.
  return { name: `${folder}/${crypto.randomUUID()}.${signature.ext}`, mime: signature.mime };
}

export async function uploadProductImages(files: File[]): Promise<{ imageUrl: string; galleryUrls: string[] }> {
  if (!files.length) {
    return { imageUrl: '', galleryUrls: [] };
  }

  const prepared = await Promise.all(files.map((file) => safeObjectName(file, 'products', PRODUCT_IMAGE_TYPES)));

  const uploadedUrls = await Promise.all(
    files.map(async (file, index) => {
      const { name, mime } = prepared[index];
      const { error } = await supabase.storage
        .from(PRODUCT_STORAGE_BUCKET)
        .upload(name, file, { upsert: false, contentType: mime });

      if (error) {
        throw new Error(`Failed to upload product image '${file.name}': ${error.message}`);
      }

      const { data } = supabase.storage.from(PRODUCT_STORAGE_BUCKET).getPublicUrl(name);
      return data.publicUrl;
    })
  );

  return {
    imageUrl: uploadedUrls[0] || '',
    galleryUrls: uploadedUrls,
  };
}

/** Uploads one public website image (content pages) under a random name. */
export async function uploadPublicImage(file: File, folder: string): Promise<string> {
  const { name, mime } = await safeObjectName(file, folder, PRODUCT_IMAGE_TYPES);
  const { error } = await supabase.storage.from(PRODUCT_STORAGE_BUCKET).upload(name, file, { upsert: false, contentType: mime });
  if (error) throw new Error(`Image upload failed: ${error.message}`);
  return supabase.storage.from(PRODUCT_STORAGE_BUCKET).getPublicUrl(name).data.publicUrl;
}

/**
 * Uploads a payment proof to the private bucket and returns its storage path
 * (payments/<uuid>.<ext>). The path is not a public link: only admins can open
 * it, through a short-lived signed URL.
 */
export async function uploadPaymentProofFile(file: File): Promise<string> {
  const { name, mime } = await safeObjectName(file, 'payments', PAYMENT_PROOF_TYPES);
  const { error } = await supabase.storage.from(PAYMENT_STORAGE_BUCKET).upload(name, file, {
    upsert: false,
    contentType: mime,
  });
  if (error) {
    throw new Error(`Failed to upload payment proof: ${error.message}`);
  }
  return name;
}

/** Storage path of an order's proof (older orders stored a public URL instead). */
export function paymentProofPath(order: { payment_proof_path?: string | null; paymentProofUrl?: string | null }): string | null {
  if (order.payment_proof_path) return order.payment_proof_path;
  const url = order.paymentProofUrl || '';
  const marker = `/${PAYMENT_STORAGE_BUCKET}/`;
  const index = url.indexOf(marker);
  return index >= 0 ? decodeURIComponent(url.slice(index + marker.length).split('?')[0]) : null;
}

/** Opens a payment proof for an admin using a link that expires after two minutes. */
export async function openPaymentProof(order: { id: string; payment_proof_path?: string | null; paymentProofUrl?: string | null }): Promise<void> {
  const path = paymentProofPath(order);
  if (!path) throw new Error('This order has no payment proof attached.');
  // Open the tab first (pop-up blockers allow it only during the click).
  const tab = window.open('', '_blank');
  // The proof page must not be able to control this admin tab.
  if (tab) tab.opener = null;
  const { data, error } = await supabase.storage.from(PAYMENT_STORAGE_BUCKET).createSignedUrl(path, 120);
  if (error || !data?.signedUrl) {
    tab?.close();
    throw new Error('Could not open the payment proof. You may need to sign in again.');
  }
  void logAdminEvent('view_payment_proof', 'order', order.id);
  if (tab) tab.location.href = data.signedUrl;
  else window.location.assign(data.signedUrl);
}

/** Records an admin action in the audit log. Never blocks the action itself. */
export async function logAdminEvent(action: string, resourceType = 'admin', resourceId?: string, details: Record<string, unknown> = {}): Promise<void> {
  try {
    await supabase.rpc('log_admin_event', {
      p_action: action,
      p_resource_type: resourceType,
      p_resource_id: resourceId ?? null,
      p_details: details,
    });
  } catch {
    // Audit logging must not break the admin screen.
  }
}

async function callRpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

export interface PlacedOrder { id: string; total: number; formattedTotal: string; product: string; status: string; date: string }

/** Creates an online order. Prices, totals and stock are checked by the database. */
export function placeOrder(input: {
  items: Array<{ product_id: string; quantity: number }>;
  customerName: string;
  phone: string;
  district: string;
  paymentMethod: string;
  paymentReference: string;
  proofPath: string;
  referralCode?: string;
}): Promise<PlacedOrder> {
  return callRpc<PlacedOrder>('place_order', {
    p_items: input.items,
    p_customer_name: input.customerName,
    p_phone: input.phone,
    p_district: input.district,
    p_payment_method: input.paymentMethod,
    p_payment_reference: input.paymentReference,
    p_proof_path: input.proofPath,
    p_referral_code: input.referralCode || null,
  });
}

export const reviewOrder = (orderId: string, action: 'approve' | 'reject') =>
  callRpc<Record<string, unknown>>('review_order', { p_order_id: orderId, p_action: action });
export const cancelOrder = (orderId: string) => callRpc<Record<string, unknown>>('cancel_order', { p_order_id: orderId });
export const deleteOrder = (orderId: string) => callRpc<void>('delete_order', { p_order_id: orderId });
export const recordInStoreSale = (input: { productId: string; quantity: number; unitPrice: number; customerName?: string; referralCode?: string }) =>
  callRpc<Record<string, unknown>>('record_in_store_sale', {
    p_product_id: input.productId,
    p_quantity: input.quantity,
    p_unit_price: input.unitPrice,
    p_customer_name: input.customerName || null,
    p_referral_code: input.referralCode || null,
  });
/** Sets stock to an exact number; fails if someone else changed it since `expected` was read. */
export const setStockLevel = (productId: string, quantity: number, expected?: number) =>
  callRpc<number>('set_stock_level', { p_product_id: productId, p_quantity: quantity, p_expected: expected ?? null });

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
