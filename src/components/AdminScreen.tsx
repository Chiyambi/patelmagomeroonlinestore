import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Product, Order, ViewMode, ProductCategory, Brand, StoreSettings, AdminRole } from '../types';
import { uploadProductImages, supabase, recordInStoreSale, openPaymentProof, logAdminEvent, setStockLevel } from '../lib/supabase';
import { downloadReceiptPdf, numberToWords } from '../lib/receiptPdf';
import { friendlyError } from '../lib/friendlyError';
import {
  PRODUCT_CATEGORIES,
  SpecEntry,
  entriesToSpecs,
  getProductSpecs,
  getProductSpecSummary,
  suggestedSpecLabels,
} from '../lib/productSpecs';
import { ClaimWarning, ContentManager } from './admin/ContentManager';
import { StoreSettingsEditor } from './admin/StoreSettingsEditor';
import { MembersPanel } from './admin/MembersPanel';
import { useReauth } from './admin/MfaComponents';
import { AuditLogPanel } from './admin/AuditLogPanel';
import { csvCell, parseCsv } from '../lib/csv';

const LOW_STOCK_THRESHOLD = 3;
/** Admin passwords: at least 12 characters with letters and numbers. */
const STRONG_PASSWORD = /^(?=.*[A-Za-z])(?=.*\d).{12,72}$/;

type CropSelection = { x: number; y: number; width: number; height: number };

function CropEditor({
  src,
  onApply,
  onSkip,
  onCancel,
}: {
  src: string;
  onApply: (crop: CropSelection) => void;
  onSkip: () => void;
  onCancel: () => void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [crop, setCrop] = useState<CropSelection>({ x: 10, y: 12.5, width: 80, height: 60 });
  const [ratio, setRatio] = useState<number | null>(null);
  const imageAspect = useRef(1);
  const interaction = useRef<{ type: 'move' | 'resize'; handle?: string; x: number; y: number; crop: CropSelection } | null>(null);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const frame = frameRef.current;
      const start = interaction.current;
      if (!frame || !start) return;
      const bounds = frame.getBoundingClientRect();
      const dx = ((event.clientX - start.x) / bounds.width) * 100;
      const dy = ((event.clientY - start.y) / bounds.height) * 100;
      if (start.type === 'move') {
        setCrop({ ...start.crop, x: Math.max(0, Math.min(100 - start.crop.width, start.crop.x + dx)), y: Math.max(0, Math.min(100 - start.crop.height, start.crop.y + dy)) });
      } else {
        const handle = start.handle || '';
        let left = start.crop.x;
        let top = start.crop.y;
        let right = start.crop.x + start.crop.width;
        let bottom = start.crop.y + start.crop.height;
        if (handle.includes('w')) left = Math.max(0, Math.min(right - 8, start.crop.x + dx));
        if (handle.includes('e')) right = Math.min(100, Math.max(left + 8, start.crop.x + start.crop.width + dx));
        if (handle.includes('n')) top = Math.max(0, Math.min(bottom - 8, start.crop.y + dy));
        if (handle.includes('s')) bottom = Math.min(100, Math.max(top + 8, start.crop.y + start.crop.height + dy));
        if (ratio) {
          const targetHeight = ((right - left) * imageAspect.current) / ratio;
          if (handle.includes('n') && !handle.includes('s')) top = Math.max(0, bottom - targetHeight);
          else bottom = Math.min(100, top + targetHeight);
          if (bottom - top < 8) bottom = Math.min(100, top + 8);
        }
        setCrop({ x: left, y: top, width: right - left, height: bottom - top });
      }
    };
    const stop = () => { interaction.current = null; };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', stop); };
  }, [ratio]);

  const begin = (type: 'move' | 'resize', event: React.PointerEvent, handle?: string) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    interaction.current = { type, handle, x: event.clientX, y: event.clientY, crop };
  };

  const setCropRatio = (nextRatio: number | null) => {
    setRatio(nextRatio);
    if (!nextRatio) return;
    setCrop((current) => {
      const height = Math.min(current.height, (current.width * imageAspect.current) / nextRatio);
      return { ...current, y: Math.max(0, Math.min(100 - height, current.y + (current.height - height) / 2)), height };
    });
  };

  const handles = [
    ['nw', 'top-[-12px] left-[-12px]', 'cursor-nwse-resize'], ['n', 'top-[-12px] left-1/2 -translate-x-1/2', 'cursor-n-resize'], ['ne', 'top-[-12px] right-[-12px]', 'cursor-nesw-resize'],
    ['w', 'top-1/2 left-[-12px] -translate-y-1/2', 'cursor-ew-resize'], ['e', 'top-1/2 right-[-12px] -translate-y-1/2', 'cursor-ew-resize'],
    ['sw', 'bottom-[-12px] left-[-12px]', 'cursor-nesw-resize'], ['s', 'bottom-[-12px] left-1/2 -translate-x-1/2', 'cursor-s-resize'], ['se', 'bottom-[-12px] right-[-12px]', 'cursor-nwse-resize'],
  ];

  return (
    <div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-4">
      <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-2xl shadow-2xl w-full max-w-3xl p-5">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div><h3 className="text-lg font-bold text-on-surface">Crop product photo</h3><p className="text-xs text-on-surface-variant mt-1">Drag the box to frame the product, or resize any edge or corner.</p></div>
          <button type="button" onClick={onCancel} className="text-2xl text-on-surface-variant">×</button>
        </div>
        <div ref={frameRef} className="relative mx-auto max-h-[70vh] w-fit max-w-full overflow-visible bg-slate-900 select-none touch-none">
          <img src={src} alt="Crop preview" className="block max-h-[60vh] max-w-full object-contain" onLoad={(event) => { imageAspect.current = event.currentTarget.naturalWidth / event.currentTarget.naturalHeight; }} />
          <div className="absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,.5)] cursor-move" style={{ left: `${crop.x}%`, top: `${crop.y}%`, width: `${crop.width}%`, height: `${crop.height}%` }} onPointerDown={(event) => begin('move', event)}>
            {handles.map(([handle, position, cursor]) => <span key={handle} aria-label={`Resize ${handle}`} className={`absolute z-10 w-8 h-8 rounded-full bg-primary border-2 border-white touch-none ${position} ${cursor}`} onPointerDown={(event) => { event.stopPropagation(); begin('resize', event, handle); }} />)}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-4"><label htmlFor="crop-ratio" className="text-sm font-semibold text-on-surface">Aspect ratio</label><select id="crop-ratio" value={ratio ?? 'free'} onChange={(event) => setCropRatio(event.target.value === 'free' ? null : Number(event.target.value))} className="border border-outline-variant rounded-lg px-2 py-1 text-sm"><option value="free">Free</option><option value="1">1:1 Square</option><option value="1.333333">4:3</option><option value="0.75">3:4</option></select><button type="button" onClick={() => { setRatio(null); setCrop({ x: 0, y: 0, width: 100, height: 100 }); }} className="border border-outline-variant rounded-lg px-3 py-1 text-sm font-semibold hover:bg-surface-container">Use full image</button></div>
        <div className="flex justify-end gap-3 mt-5">
          <button type="button" onClick={onSkip} className="border border-outline-variant rounded-xl px-4 py-2 font-bold text-sm">Skip crop</button>
          <button type="button" onClick={() => onApply(crop)} className="bg-primary text-on-primary rounded-xl px-5 py-2 font-bold text-sm">Use crop</button>
        </div>
      </div>
    </div>
  );
}

async function cropImageFile(file: File, crop: CropSelection): Promise<File> {
  const src = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = src;
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('Could not read image')); });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * crop.width / 100));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * crop.height / 100));
    canvas.getContext('2d')?.drawImage(image, image.naturalWidth * crop.x / 100, image.naturalHeight * crop.y / 100, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type || 'image/jpeg', 0.92));
    if (!blob) throw new Error('Could not create cropped image');
    return new File([blob], file.name, { type: blob.type });
  } finally { URL.revokeObjectURL(src); }
}

interface AdminScreenProps {
  orders: Order[];
  products: Product[];
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onDeleteProduct: (productId: string) => void;
  onRestoreProduct?: (productId: string) => void;
  onCancelOrder: (orderId: string) => void;
  onDeleteOrder: (orderId: string) => Promise<void>;
  onNavigate: (view: ViewMode) => void;
  onLogout?: () => void;
  onNotify?: (message: string) => void;
  onGenerateReceipt?: (order?: Order | null) => void;
  onReviewOrder?: (orderId: string, action: 'approve' | 'reject') => Promise<void> | void;
  onRecordInStoreSale: (order: Order) => Promise<void> | void;
  adminRole: AdminRole;
  settings: StoreSettings;
}

// ──────────────────────────────────────────────
// Product Form State (reused for Add + Edit)
// ──────────────────────────────────────────────
interface ProductFormState {
  name: string;
  brand: Brand;
  price: string;
  badge: string;
  specs: SpecEntry[];
  condition: 'New' | 'Refurbished' | 'Fairly Used';
  category: ProductCategory;
  stockStatus: 'In Stock' | 'Out of Stock' | 'Pre-order';
  stockQuantity: number;
  description: string;
  warrantyText: string;
  image: string;
  galleryImages: string[];
  isFeatured: boolean;
}

function suggestedSpecEntries(category: ProductCategory): SpecEntry[] {
  return suggestedSpecLabels(category).map((label, index) => ({
    id: `${category}-${index}-${label}`,
    label,
    value: '',
  }));
}

function createDefaultForm(): ProductFormState {
  return {
    name: '',
    brand: '',
    price: '',
    badge: '',
    specs: suggestedSpecEntries('Supplement'),
    condition: 'New',
    category: 'Supplement',
    stockStatus: 'In Stock',
    stockQuantity: 1,
    description: '',
    warrantyText: '',
    image: '',
    galleryImages: [],
    isFeatured: false,
  };
}

function productToForm(p: Product): ProductFormState {
  return {
    name: p.name,
    brand: p.brand,
    price: String(p.price),
    badge: p.badge || '',
    specs: Object.entries(getProductSpecs(p)).map(([label, value], index) => ({
      id: `${p.id}-${index}-${label}`,
      label,
      value,
    })),
    condition: p.condition,
    category: p.category || 'Uncategorized',
    stockStatus: (p.stockStatus as any) || 'In Stock',
    stockQuantity: p.stockQuantity ?? 0,
    description: p.description || '',
    warrantyText: p.warrantyText || '',
    image: p.image,
    galleryImages: p.galleryImages || [],
    isFeatured: Boolean(p.is_featured),
  };
}

// ──────────────────────────────────────────────
// Blob URL detection helper
// A blob: URL only exists in the browser tab that created it.
// Any product image stored as blob: is broken for all other devices.
// ──────────────────────────────────────────────
function isBlobUrl(url: string | undefined | null): boolean {
  return typeof url === 'string' && url.startsWith('blob:');
}

function hasBrokenImage(p: { image?: string; galleryImages?: string[] }): boolean {
  if (isBlobUrl(p.image)) return true;
  if (p.galleryImages?.some(isBlobUrl)) return true;
  return false;
}

// ──────────────────────────────────────────────
// CSV Export helper
// ──────────────────────────────────────────────
function exportCSV(rows: Record<string, any>[], filename: string) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const csv = [
    headers.join(','),
    ...rows.map((row) =>
      headers
        .map((h) => csvCell(row[h]))
        .join(',')
    ),
  ].join('\n');
  void logAdminEvent('export_csv', 'export', filename, { rows: rows.length });
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ──────────────────────────────────────────────
// Main Component
// ──────────────────────────────────────────────
export const AdminScreen: React.FC<AdminScreenProps> = ({
  orders,
  products,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onRestoreProduct,
  onCancelOrder,
  onDeleteOrder,
  onNavigate,
  onLogout,
  onNotify,
  settings,
  onGenerateReceipt,
  onReviewOrder,
  onRecordInStoreSale,
  adminRole,
}) => {
  const isOwner = adminRole === 'owner';
  const [activeNav, setActiveNav] = useState<'dashboard' | 'inventory' | 'orders' | 'customers' | 'members' | 'content' | 'settings'>('dashboard');
  const [inventoryFilter, setInventoryFilter] = useState<'all' | 'active'>('all');

  // ── Modal state ──
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null); // null = add mode
  const [showStockModal, setShowStockModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<Product | null>(null);
  const [orderDeleteConfirm, setOrderDeleteConfirm] = useState<Order | null>(null);
  const [showInStoreSaleModal, setShowInStoreSaleModal] = useState(false);
  const [saleProductId, setSaleProductId] = useState('');
  const [saleQuantity, setSaleQuantity] = useState('1');
  const [salePrice, setSalePrice] = useState('');
  const [saleCustomer, setSaleCustomer] = useState('');
  const [saleError, setSaleError] = useState('');
  const [saleSaving, setSaleSaving] = useState(false);

  // ── Product form (shared by Add & Edit) ──
  const [form, setForm] = useState<ProductFormState>(createDefaultForm());
  const [isUploadingImages, setIsUploadingImages] = useState(false);
  const [cropQueue, setCropQueue] = useState<{ files: File[]; index: number; src: string } | null>(null);

  // ── Stock quick-update (controlled) ──
  const [stockEdits, setStockEdits] = useState<Record<string, number>>({});

  // ── CSV Bulk Import ──
  const csvImportRef = useRef<HTMLInputElement>(null);

  // ── Admin User Management State ──
  const [adminUsers, setAdminUsers] = useState<Array<{ user_id: string; email: string; name?: string; role?: AdminRole }>>([]);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<AdminRole>('staff');
  const [manageUserLoading, setManageUserLoading] = useState(false);
  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');

  const selectedSaleProduct = products.find((product) => product.id === saleProductId);

  const openInStoreSaleModal = () => {
    const firstAvailable = products.find((product) => Number(product.stockQuantity ?? 0) > 0 && product.is_active !== false);
    setSaleProductId(firstAvailable?.id || '');
    setSaleQuantity('1');
    setSalePrice(firstAvailable ? String(firstAvailable.price) : '');
    setSaleCustomer('');
    setSaleError('');
    setShowInStoreSaleModal(true);
  };

  const handleRecordInStoreSale = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedSaleProduct) return setSaleError('Select a product first.');
    const quantity = Number.parseInt(saleQuantity, 10);
    const unitPrice = Number(salePrice);
    if (!Number.isInteger(quantity) || quantity <= 0) return setSaleError('Quantity must be a positive whole number.');
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) return setSaleError('Sale price must be greater than zero.');
    if (quantity > Number(selectedSaleProduct.stockQuantity ?? 0)) return setSaleError('Not enough stock available.');
    setSaleSaving(true);
    setSaleError('');
    try {
      // Stock, the order and the staff member who sold it are saved together;
      // if any part fails, nothing is saved.
      const row = await recordInStoreSale({
        productId: selectedSaleProduct.id,
        quantity,
        unitPrice,
        customerName: saleCustomer.trim() || undefined,
      });
      const order = { ...(row as unknown as Order), source: 'in_store' } as Order;
      const total = Number(order.total);
      await onRecordInStoreSale(order);
      void logAdminEvent('generate_receipt', 'order', order.id);
      downloadReceiptPdf({
        receiptNumber: order.id,
        date: order.date,
        customerName: order.customerName,
        amountKwacha: String(Math.floor(total)),
        amountCents: String(Math.round((total - Math.floor(total)) * 100)).padStart(2, '0'),
        amountWords: `${numberToWords(Math.floor(total))} Kwacha`,
        purpose: order.product,
        settings,
      });
      onNotify?.(`Recorded in-store sale for ${order.product}.`);
      setShowInStoreSaleModal(false);
    } catch (error) {
      setSaleError(error instanceof Error ? error.message : 'Could not record in-store sale.');
    } finally {
      setSaleSaving(false);
    }
  };

  const { run: withReauth, dialog: reauthDialog } = useReauth();

  /** Calls the owner-only admin-users Edge Function and returns its JSON, throwing its error message. */
  const callAdminUsers = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('admin-users', { body });
    if (error) {
      let message = error.message;
      const context = (error as { context?: Response }).context;
      if (context && typeof context.json === 'function') {
        try {
          const payload = await context.json();
          if (payload?.error) message = payload.error;
        } catch { /* keep generic message */ }
      }
      throw new Error(message);
    }
    return data;
  };

  useEffect(() => {
    if (!isOwner) return;
    callAdminUsers({ action: 'list' })
      .then((data) => { if (data?.users) setAdminUsers(data.users); })
      .catch(() => { /* list is optional; errors show when acting */ });
  }, [isOwner]);

  const handleCreateAdminUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserEmail || !newUserPassword) return;
    if (!STRONG_PASSWORD.test(newUserPassword)) {
      onNotify?.('⚠️ Use at least 12 characters, with letters and numbers.');
      return;
    }
    setManageUserLoading(true);
    try {
      await withReauth(() => callAdminUsers({ action: 'create', email: newUserEmail, name: newUserName, password: newUserPassword, role: newUserRole }));
      onNotify?.(`Created admin user: ${newUserEmail}. They will set up their authenticator app at first sign-in.`);
      setNewUserEmail('');
      setNewUserName('');
      setNewUserPassword('');
      const data = await callAdminUsers({ action: 'list' });
      if (data?.users) setAdminUsers(data.users);
    } catch (err) {
      onNotify?.(`⚠️ Could not create the account: ${friendlyError(err)}`);
    }
    setManageUserLoading(false);
  };

  const handleDeleteAdminUser = async (userId: string) => {
    setManageUserLoading(true);
    try {
      await withReauth(() => callAdminUsers({ action: 'delete', userId }));
      onNotify?.('Admin account removed. Their access stopped immediately.');
      setAdminUsers((prev) => prev.filter((u) => u.user_id !== userId));
    } catch (err) {
      onNotify?.(`⚠️ Could not remove the account: ${friendlyError(err)}`);
    }
    setManageUserLoading(false);
  };

  const handleResetAdminPassword = async (userId: string) => {
    if (!STRONG_PASSWORD.test(resetPassword)) return onNotify?.('⚠️ Use at least 12 characters, with letters and numbers.');
    setManageUserLoading(true);
    try {
      await withReauth(() => callAdminUsers({ action: 'reset_password', userId, password: resetPassword }));
      onNotify?.('Password reset. They will be signed out everywhere.');
    } catch (err) {
      onNotify?.(`⚠️ Could not reset the password: ${friendlyError(err)}`);
    }
    setResetUserId(null); setResetPassword(''); setManageUserLoading(false);
  };

  const handleConfirmDeleteOrder = async (orderId: string) => {
    try {
      await withReauth(() => onDeleteOrder(orderId));
    } catch (err) {
      onNotify?.(`⚠️ ${friendlyError(err)}`);
    }
  };

  // ──────────────────────────────────────────────
  // Computed dashboard stats (from real data)
  // ──────────────────────────────────────────────
  const stats = useMemo(() => {
    const totalRevenue = orders
      .filter((o) => o.status === 'Paid' || o.status === 'Shipped')
      .reduce((acc, o) => acc + (o.total || 0), 0);

    const pendingCount = orders.filter((o) => o.status === 'Pending' || o.status === 'Pending Verification').length;
    const newOrderCount = pendingCount;

    const lowStockItems = products.filter(
      (p) => Number(p.stockQuantity ?? 0) > 0 && Number(p.stockQuantity ?? 0) <= LOW_STOCK_THRESHOLD
    );
    const outOfStockItems: Product[] = [];

    // Payment method distribution — normalized for robust statistics
    const paymentCounts: Record<string, number> = { airtel: 0, mpamba: 0, bank: 0 };
    orders.forEach((o) => {
      const m = (o.paymentMethod || '').toLowerCase();
      if (m.includes('airtel')) paymentCounts.airtel += 1;
      else if (m.includes('mpamba') || m.includes('tnm')) paymentCounts.mpamba += 1;
      else if (m.includes('bank')) paymentCounts.bank += 1;
      else if (m) {
        paymentCounts[m] = (paymentCounts[m] || 0) + 1;
      }
    });
    const totalPayments = orders.length || 1;

    // Unique customers derived from orders
    const customerMap = new Map<string, { name: string; phone: string; district: string; orders: Order[] }>();
    orders.forEach((o) => {
      const name = String(o.customerName || 'Customer');
      const phone = String(o.phoneNumber || '').replace(/\D/g, '').slice(0, 10);
      const key = phone || name;
      if (!customerMap.has(key)) {
        customerMap.set(key, { name, phone, district: String(o.district || ''), orders: [] });
      }
      customerMap.get(key)!.orders.push(o);
    });
    const customers = Array.from(customerMap.values());

    return {
      totalRevenue,
      pendingCount,
      newOrderCount,
      lowStockItems,
      outOfStockItems,
      paymentCounts,
      totalPayments,
      customers,
    };
  }, [orders, products]);

  // ──────────────────────────────────────────────
  // Product modal open/close
  // ──────────────────────────────────────────────
  const openAddModal = () => {
    setEditingProduct(null);
    setForm(createDefaultForm());
    setShowProductModal(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setForm(productToForm(product));
    setShowProductModal(true);
  };

  const closeProductModal = () => {
    if (cropQueue) URL.revokeObjectURL(cropQueue.src);
    setCropQueue(null);
    setShowProductModal(false);
    setEditingProduct(null);
    setForm(createDefaultForm());
  };

  // ──────────────────────────────────────────────
  // Image upload: upload to Supabase Storage, not blob URLs
  // ──────────────────────────────────────────────
  const uploadImageFiles = async (files: File[]) => {
    setIsUploadingImages(true);
    try {
      const { imageUrl, galleryUrls } = await uploadProductImages(files);
      if (isBlobUrl(imageUrl) || galleryUrls.some(isBlobUrl)) throw new Error('Upload failed. Please ensure the product image bucket is configured correctly.');
      setForm((prev) => ({ ...prev, image: prev.image || imageUrl, galleryImages: [...prev.galleryImages, ...galleryUrls] }));
      onNotify?.(`✅ ${files.length} image(s) uploaded successfully.`);
    } catch (err: any) {
      onNotify?.(`⚠️ ${friendlyError(err)}`);
      console.error('[Image Upload] Failed:', err);
    } finally { setIsUploadingImages(false); }
  };

  const handleImageFilesChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList) as File[];
    const src = URL.createObjectURL(files[0]);
    setCropQueue({ files, index: 0, src });
    e.target.value = '';
  };

  const finishCropFile = async (file: File, crop?: CropSelection) => {
    if (!cropQueue) return;
    const processed = crop ? await cropImageFile(file, crop) : file;
    const nextIndex = cropQueue.index + 1;
    if (nextIndex < cropQueue.files.length) {
      URL.revokeObjectURL(cropQueue.src);
      setCropQueue({ files: cropQueue.files, index: nextIndex, src: URL.createObjectURL(cropQueue.files[nextIndex]) });
      await uploadImageFiles([processed]);
    } else {
      URL.revokeObjectURL(cropQueue.src);
      setCropQueue(null);
      await uploadImageFiles([processed]);
    }
  };

  const handleRemoveImage = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      galleryImages: prev.galleryImages.filter((_, i) => i !== idx),
      image: idx === 0 && prev.galleryImages.length > 1 ? prev.galleryImages[1] : prev.image,
    }));
  };

  const handleCategoryChange = (category: ProductCategory) => {
    setForm((current) => {
      const existingLabels = new Set(current.specs.map((entry) => entry.label.trim().toLowerCase()).filter(Boolean));
      const newSuggestions = suggestedSpecEntries(category).filter(
        (entry) => !existingLabels.has(entry.label.toLowerCase())
      );
      return { ...current, category, specs: [...current.specs, ...newSuggestions] };
    });
  };

  // ──────────────────────────────────────────────
  // Save product (add or edit)
  // ──────────────────────────────────────────────
  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.price.trim()) return;

    // Block saving if an upload is still in progress
    if (isUploadingImages) {
      onNotify?.('⚠️ Please wait for the image upload to finish before saving.');
      return;
    }

    // Block saving if any image is a blob: URL (local-only, broken for other devices)
    if (isBlobUrl(form.image)) {
      onNotify?.('⚠️ The image URL appears to be a local blob. Please use the "Upload Images" button to upload to cloud storage.');
      return;
    }
    const brokenGallery = form.galleryImages.filter(isBlobUrl);
    if (brokenGallery.length > 0) {
      onNotify?.(`⚠️ ${brokenGallery.length} gallery image(s) are local blobs and won't display on other devices. Please re-upload them.`);
      return;
    }

    const finalImage = form.image || (form.galleryImages.length > 0 ? form.galleryImages[0] : '');
    const stockQty = Number(form.stockQuantity ?? 0);
    const specs = entriesToSpecs(form.specs);

    const productData: Product = {
      id: editingProduct ? editingProduct.id : `prod-${Date.now()}`,
      name: form.name.trim(),
      brand: form.brand.trim() || 'Other',
      price: Number(form.price),
      formattedPrice: `MWK ${Number(form.price).toLocaleString()}`,
      ram: '',
      ssd: '',
      badge: form.badge || undefined,
      specs,
      condition: form.condition,
      image: finalImage,
      galleryImages: form.galleryImages.length > 0 ? form.galleryImages : undefined,
      description: form.description.trim() || undefined,
      warrantyText: form.warrantyText.trim() || undefined,
      stockQuantity: stockQty,
      stockStatus: stockQty <= 0 ? 'Out of Stock' : form.stockStatus,
      rating: editingProduct?.rating,
      reviewsCount: editingProduct?.reviewsCount,
      category: form.category,
      is_active: true,
      is_featured: form.isFeatured,
    };

    if (editingProduct) {
      onUpdateProduct(productData);
      onNotify?.(`✅ "${productData.name}" updated successfully!`);
    } else {
      onAddProduct(productData);
      onNotify?.(`✅ "${productData.name}" added to catalog!`);
    }

    closeProductModal();
  };

  // ──────────────────────────────────────────────
  // Stock modal save (was broken — now controlled)
  // ──────────────────────────────────────────────
  const handleSaveStockLevels = () => {
    const updates = Object.entries(stockEdits);
    if (updates.length === 0) {
      setShowStockModal(false);
      return;
    }
    void (async () => {
      const failures: string[] = [];
      for (const [productId, qty] of updates) {
        const product = products.find((p) => p.id === productId);
        if (!product) continue;
        try {
          await setStockLevel(productId, Math.max(0, Math.floor(Number(qty))), Number(product.stockQuantity ?? 0));
        } catch (error) {
          failures.push(`${product.name}: ${friendlyError(error)}`);
        }
      }
      if (failures.length) onNotify?.(`⚠️ ${failures.join(' ')}`);
    })();
    setStockEdits({});
    setShowStockModal(false);
    onNotify?.('Saving stock levels…');
  };

  // ──────────────────────────────────────────────
  // CSV bulk import
  // ──────────────────────────────────────────────
  const handleCSVImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    if (file.size > 2 * 1024 * 1024) {
      onNotify?.('⚠️ CSV files must be under 2 MB.');
      e.target.value = '';
      return;
    }
    reader.onload = (ev) => {
      let rows: string[][];
      try {
        rows = parseCsv(String(ev.target?.result ?? ''), 501);
      } catch (error) {
        onNotify?.(`⚠️ ${error instanceof Error ? error.message : 'Could not read the CSV file.'}`);
        return;
      }
      if (rows.length < 2) {
        onNotify?.('⚠️ CSV must have a header row and at least one data row.');
        return;
      }
      const headers = rows[0].map((h) => h.trim());
      const allowedCategories = new Set<string>(PRODUCT_CATEGORIES);
      let imported = 0;
      const skipped: number[] = [];
      for (let i = 1; i < rows.length; i++) {
        const row: Record<string, string> = {};
        headers.forEach((h, idx) => { row[h] = (rows[i][idx] || '').trim(); });
        const name = row.name?.slice(0, 160);
        const price = Number(row.price);
        const stock = Number(row.stockQuantity || row.stock_quantity || 0);
        const image = row.image || '';
        // Reject rows that are not plain, sensible product data.
        if (!name || !Number.isFinite(price) || price <= 0 || price >= 1e9
          || !Number.isInteger(stock) || stock < 0 || stock > 1e6
          || (image && !/^https:\/\/[^\s"'<>]+$/i.test(image))) {
          skipped.push(i + 1);
          continue;
        }
        const prod: Product = {
          id: `import-${Date.now()}-${i}`,
          name: name.replace(/^[=+\-@]+/, ''),
          brand: ((row.brand || 'Other').slice(0, 80)) as Brand,
          price,
          formattedPrice: `MWK ${price.toLocaleString()}`,
          ram: '',
          ssd: '',
          condition: 'New',
          image,
          stockQuantity: stock,
          stockStatus: stock > 0 ? 'In Stock' : 'Out of Stock',
          category: (allowedCategories.has(row.category) ? row.category : 'Uncategorized') as ProductCategory,
          description: (row.description || '').slice(0, 5000),
          is_active: true,
        };
        onAddProduct(prod);
        imported++;
      }
      onNotify?.(`✅ Imported ${imported} product(s) from CSV.${skipped.length ? ` Skipped invalid row(s): ${skipped.slice(0, 10).join(', ')}${skipped.length > 10 ? '…' : ''}.` : ''}`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // ──────────────────────────────────────────────
  // Admin receipt download (was .txt — now PDF)
  // ──────────────────────────────────────────────
  const handleDownloadReceipt = (ord: Order) => {
    if (ord.status !== 'Paid' && ord.status !== 'Shipped') {
      onNotify?.('Receipt will be available after admin confirms payment.');
      return;
    }

    const kwacha = Math.floor(ord.total || 0);
    const cents = Math.round(((ord.total || 0) - kwacha) * 100);
    const amountWords = `${numberToWords(kwacha)}${cents ? ` and ${cents}/100` : ''} Kwacha`;

    try {
      const linkedProduct = ord.productId ? products.find((product) => product.id === ord.productId) : undefined;
      const purpose = linkedProduct?.name || ord.product || 'Product purchase';
      void logAdminEvent('generate_receipt', 'order', ord.id);
      downloadReceiptPdf({
        receiptNumber: ord.id,
        date: ord.date || new Date().toISOString().split('T')[0],
        customerName: ord.customerName || 'Customer',
        amountKwacha: String(kwacha),
        amountCents: String(cents).padStart(2, '0'),
        amountWords,
        purpose,
        settings: {
          ...settings,
          addressLines: Array.isArray(settings.addressLines) ? settings.addressLines : [],
        },
      });
      onNotify?.(`Downloaded receipt ${ord.id} as PDF`);
    } catch (error) {
      console.error('Receipt download failed', error);
      const receiptText = [
        `${settings.businessName} Receipt ${ord.id}`,
        `Customer: ${ord.customerName || 'Customer'}`,
        `Product: ${ord.product || 'Product purchase'}`,
        `Amount: MWK ${Number(ord.total || 0).toLocaleString()}`,
        `Date: ${ord.date || new Date().toISOString().split('T')[0]}`,
      ].join('\n');
      const fallback = document.createElement('a');
      fallback.href = `data:text/plain;charset=utf-8,${encodeURIComponent(receiptText)}`;
      fallback.download = `Receipt-${ord.id}.txt`;
      document.body.appendChild(fallback);
      fallback.click();
      fallback.remove();
      onNotify?.('PDF unavailable; downloaded a receipt summary instead.');
    }
  };

  // ──────────────────────────────────────────────
  // Render
  // ──────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-surface-container-low text-on-surface flex flex-col md:flex-row">
      {reauthDialog}
      {/* Sidebar */}
      <aside className="w-full md:w-64 bg-surface-container-lowest border-r border-outline-variant/40 p-stack-md flex flex-col justify-between shrink-0">
        <div>
          <div className="flex items-center justify-between mb-stack-lg">
            <div>
              <h2 className="text-body-lg font-bold text-primary">{settings.businessName}</h2>
              <span className="text-xs text-on-surface-variant font-bold uppercase tracking-wider block">
                Store Admin
              </span>
            </div>
            <button
              onClick={() => onNavigate('home')}
              className="text-xs text-primary hover:underline font-bold"
              title="Return to Store Front"
            >
              Store Front
            </button>
          </div>

          <nav className="space-y-1">
            {[
              { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
              { id: 'inventory', label: 'Inventory', icon: 'inventory_2' },
              { id: 'orders', label: 'Orders', icon: 'shopping_bag' },
              { id: 'customers', label: 'Customers', icon: 'group' },
              { id: 'members', label: 'Members & Referrals', icon: 'diversity_3' },
              { id: 'content', label: 'Website Content', icon: 'article' },
              ...(isOwner ? [{ id: 'settings' as const, label: 'Settings', icon: 'settings' }] : []),
            ].map((nav) => (
              <button
                key={nav.id}
                onClick={() => setActiveNav(nav.id as any)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-label-bold text-sm transition-all ${
                  activeNav === nav.id
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[20px]">{nav.icon}</span>
                <span>{nav.label}</span>
                {/* Alert badges */}
                {nav.id === 'orders' && stats.newOrderCount > 0 && (
                  <span className="ml-auto bg-error text-on-error text-[9px] font-black px-1.5 py-0.5 rounded-full">
                    {stats.newOrderCount}
                  </span>
                )}
                {nav.id === 'inventory' && stats.lowStockItems.length > 0 && (
                  <span className="ml-auto bg-amber-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full">
                    {stats.lowStockItems.length}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="pt-stack-md border-t border-outline-variant/30 mt-6">
          <button
            onClick={() => exportCSV(orders.map((o) => ({
              'Order ID': o.id, Customer: o.customerName, Product: o.product,
              Total: o.total, Status: o.status, Date: o.date || '',
              Phone: o.phoneNumber || '', District: o.district || '',
              'Payment Method': o.paymentMethod || '',
            })), 'orders.csv')}
            className="w-full bg-secondary-container text-on-secondary-container py-2.5 rounded-xl font-label-bold text-xs flex items-center justify-center gap-2 hover:brightness-95 transition-all mb-4"
          >
            <span className="material-symbols-outlined text-[18px]">download</span>
            <span>Export Orders CSV</span>
          </button>

          <div className="flex items-center justify-between p-2 bg-surface-container rounded-xl">
            <div className="flex items-center gap-3 overflow-hidden">
              <div className="w-9 h-9 rounded-full bg-primary text-on-primary flex items-center justify-center font-bold text-sm shrink-0">
                AD
              </div>
              <div className="overflow-hidden">
                <span className="text-xs font-bold block text-on-surface truncate">{isOwner ? 'Owner' : 'Staff'}</span>
                <span className="text-[10px] text-on-surface-variant truncate block">Signed in</span>
              </div>
            </div>
            {onLogout && (
              <button
                onClick={onLogout}
                title="Log Out"
                className="p-1.5 rounded-lg text-on-surface-variant hover:text-red-600 hover:bg-red-50 transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">logout</span>
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-margin-mobile md:p-margin-desktop overflow-y-auto">
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-stack-lg">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-headline-lg font-bold text-on-surface">
                {activeNav === 'dashboard' && 'Dashboard Overview'}
                {activeNav === 'inventory' && 'Inventory Management'}
                {activeNav === 'orders' && 'All Orders'}
                {activeNav === 'customers' && 'Customer Directory'}
                {activeNav === 'members' && 'Members & Referrals'}
                {activeNav === 'content' && 'Website Content'}
                {activeNav === 'settings' && 'Store Settings'}
              </h1>
              <span className="bg-secondary-container/80 text-on-secondary-container text-[11px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-secondary"></span>
                System Online
              </span>
            </div>
            <p className="text-on-surface-variant text-body-md">
              Real-time store performance, mobile payments &amp; inventory tracking.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            {onLogout && (
              <button
                onClick={onLogout}
                className="bg-red-500/10 hover:bg-red-500/20 text-red-600 border border-red-200 px-4 py-2.5 rounded-xl font-bold text-sm transition-all flex items-center gap-2"
              >
                <span className="material-symbols-outlined text-[18px]">logout</span>
                <span>Log Out</span>
              </button>
            )}
            <button
              onClick={() => setShowStockModal(true)}
              className="bg-surface-container-lowest border border-outline-variant text-on-surface px-4 py-2.5 rounded-xl font-label-bold text-sm hover:bg-surface-container transition-all flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">edit_note</span>
              <span>Update Stock</span>
            </button>
            <button
              onClick={openAddModal}
              className="bg-primary text-on-primary px-5 py-2.5 rounded-xl font-label-bold text-sm hover:brightness-110 active:scale-95 transition-all shadow-md flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              <span>Add Product</span>
            </button>
          </div>
        </div>

        {/* ── TAB: DASHBOARD ── */}
        {activeNav === 'dashboard' && (
          <>
            {/* Low stock + new order alerts */}
            {(stats.lowStockItems.length > 0 || stats.outOfStockItems.length > 0 || stats.newOrderCount > 0) && (
              <div className="space-y-2 mb-stack-lg">
                {stats.newOrderCount > 0 && (
                  <div className="flex items-center gap-3 bg-primary-container/20 border border-primary/20 rounded-xl px-4 py-3 text-sm">
                    <span className="material-symbols-outlined text-primary text-[20px]">notifications_active</span>
                    <span className="font-bold text-primary">{stats.newOrderCount} new paid order{stats.newOrderCount > 1 ? 's' : ''} awaiting fulfilment.</span>
                    <button onClick={() => setActiveNav('orders')} className="ml-auto text-primary text-xs font-bold underline">View Orders →</button>
                  </div>
                )}
                {stats.lowStockItems.length > 0 && (
                  <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm">
                    <span className="material-symbols-outlined text-amber-600 text-[20px]">warning</span>
                    <span className="font-bold text-amber-800">
                      {stats.lowStockItems.length} item{stats.lowStockItems.length > 1 ? 's' : ''} low on stock: {stats.lowStockItems.map((p) => p.name).join(', ')}
                    </span>
                    <button onClick={() => setActiveNav('inventory')} className="ml-auto text-amber-700 text-xs font-bold underline">View Inventory →</button>
                  </div>
                )}
                {stats.outOfStockItems.length > 0 && (
                  <div className="flex items-center gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm">
                    <span className="material-symbols-outlined text-red-600 text-[20px]">inventory</span>
                    <span className="font-bold text-red-800">
                      {stats.outOfStockItems.length} item{stats.outOfStockItems.length > 1 ? 's' : ''} out of stock.
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Stats Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter mb-stack-lg">
              <div className="bg-surface-container-lowest p-stack-md rounded-2xl border border-outline-variant/30 shadow-sm flex flex-col justify-between">
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Total Revenue</span>
                  <span className="p-2 bg-primary-container/20 text-primary rounded-xl">
                    <span className="material-symbols-outlined text-[20px]">payments</span>
                  </span>
                </div>
                <div>
                  <span className="text-headline-md font-bold text-primary block">
                    MWK {stats.totalRevenue.toLocaleString()}
                  </span>
                  <span className="text-xs text-on-surface-variant block mt-1">
                    From {orders.filter((o) => o.status === 'Paid' || o.status === 'Shipped').length} fulfilled orders
                  </span>
                </div>
              </div>

              <div className="bg-surface-container-lowest p-stack-md rounded-2xl border border-outline-variant/30 shadow-sm flex flex-col justify-between">
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Pending Orders</span>
                  <span className="p-2 bg-amber-500/10 text-amber-600 rounded-xl">
                    <span className="material-symbols-outlined text-[20px]">pending_actions</span>
                  </span>
                </div>
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-headline-md font-bold text-on-surface">{stats.pendingCount}</span>
                    {stats.pendingCount > 0 && (
                      <span className="bg-error-container text-on-error-container text-[10px] font-bold px-2 py-0.5 rounded-full">URGENT</span>
                    )}
                  </div>
                  <span className="text-xs text-on-surface-variant block mt-1">Awaiting verification</span>
                </div>
              </div>

              <div className="bg-surface-container-lowest p-stack-md rounded-2xl border border-outline-variant/30 shadow-sm flex flex-col justify-between">
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Low Stock Alerts</span>
                  <span className="p-2 bg-error-container/40 text-error rounded-xl">
                    <span className="material-symbols-outlined text-[20px]">warning</span>
                  </span>
                </div>
                <div>
                  <span className="text-headline-md font-bold text-error block">{stats.lowStockItems.length + stats.outOfStockItems.length} Items</span>
                  <span className="text-xs text-on-surface-variant block mt-1">
                    {stats.outOfStockItems.length} out of stock
                  </span>
                </div>
              </div>

              <div className="bg-surface-container-lowest p-stack-md rounded-2xl border border-outline-variant/30 shadow-sm flex flex-col justify-between">
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">Total Products</span>
                  <span className="p-2 bg-secondary-container/30 text-secondary rounded-xl">
                    <span className="material-symbols-outlined text-[20px]">inventory_2</span>
                  </span>
                </div>
                <div>
                  <span className="text-headline-md font-bold text-on-surface block">{products.length}</span>
                  <span className="text-xs text-secondary font-bold block mt-1">
                    {products.filter((p) => Number(p.stockQuantity ?? 0) > 0).length} in stock
                  </span>
                </div>
              </div>
            </div>

            {/* Payment Methods breakdown */}
            <div className="mb-stack-lg">
              <div className="bg-surface-container-lowest p-margin-desktop rounded-2xl border border-outline-variant/30 shadow-sm max-w-xl">
                <h3 className="text-body-lg font-bold text-on-surface mb-1">Payment Methods</h3>
                <p className="text-xs text-on-surface-variant mb-4">Distribution from real orders</p>
                <div className="space-y-4">
                  {(['airtel', 'mpamba', 'bank'] as const).map((method) => {
                    const count = stats.paymentCounts[method] || 0;
                    const pct = Math.round((count / stats.totalPayments) * 100);
                    return (
                      <div key={method}>
                        <div className="flex justify-between text-xs font-bold mb-1">
                          <span className={method === 'airtel' ? 'text-red-700' : method === 'mpamba' ? 'text-green-700' : 'text-primary'}>
                            {method === 'airtel' ? 'Airtel Money' : method === 'mpamba' ? 'TNM Mpamba' : 'Bank Transfer'} ({pct}%)
                          </span>
                          <span>{count} orders</span>
                        </div>
                        <div className="w-full h-2.5 bg-surface-container rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${method === 'airtel' ? 'bg-red-600' : method === 'mpamba' ? 'bg-green-600' : 'bg-primary'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Recent Orders */}
            <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-margin-desktop shadow-sm">
              <div className="flex justify-between items-center mb-stack-md">
                <div>
                  <h3 className="text-body-lg font-bold text-on-surface">Recent Orders</h3>
                  <p className="text-xs text-on-surface-variant">Live purchases</p>
                </div>
                <button onClick={() => setActiveNav('orders')} className="text-xs font-bold text-primary hover:underline">
                  View All →
                </button>
              </div>
            <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-outline-variant/40 text-on-surface-variant font-bold text-xs uppercase tracking-wider">
                      <th className="py-3 px-4">Order ID</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-4">Total</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Payment Proof</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.slice(0, 5).map((ord) => (
                      <tr key={ord.id} className="border-b border-outline-variant/20 hover:bg-surface-container-low transition-colors">
                        <td className="py-3.5 px-4 font-bold text-primary">{ord.id}</td>
                        <td className="py-3.5 px-4 font-medium text-on-surface">{ord.customerName}</td>
                        <td className="py-3.5 px-4 text-on-surface-variant"><div>{ord.product}</div><span className={`text-[10px] font-bold uppercase ${ord.source === 'in_store' ? 'text-emerald-700' : 'text-primary'}`}>{ord.source === 'in_store' ? 'In-store' : 'Online'}</span>{ord.referral_code && <span className="ml-2 text-[10px] font-bold uppercase text-secondary" title={ord.referrer_id ? 'Credited to a member' : 'Code not matched to a member'}>Ref {ord.referral_code}</span>}</td>
                        <td className="py-3.5 px-4 font-bold text-on-surface">{ord.formattedTotal}</td>
                        <td className="py-3.5 px-4">
                          <StatusBadge status={ord.status} />
                        </td>
                        <td className="py-3.5 px-4">
                          {ord.source === 'in_store' ? <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2 py-1 rounded-md text-xs font-bold"><span className="material-symbols-outlined text-[14px]">storefront</span>Paid in store</span> : (ord.payment_proof_path || ord.paymentProofUrl) ? (
                            <span className="inline-flex flex-col items-start gap-1">
                              <button
                                type="button"
                                onClick={() => openPaymentProof(ord).catch((error) => onNotify?.(`⚠️ ${friendlyError(error)}`))}
                                className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 px-2 py-1 rounded-md text-xs font-bold hover:bg-blue-100 transition-colors"
                              >
                                <span className="material-symbols-outlined text-[14px]">visibility</span>
                                View
                              </button>
                              {ord.payment_reference && <span className="text-[10px] font-mono text-on-surface-variant" title="Transaction ID: check it in your Airtel / Mpamba / bank statement">Txn {ord.payment_reference}</span>}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 px-2 py-1 rounded-md text-xs font-bold">
                              <span className="material-symbols-outlined text-[14px]">pending</span>
                              Awaiting
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); handleDownloadReceipt(ord); }} className="p-2 rounded-lg bg-surface-container border border-outline-variant/50 text-on-surface hover:bg-surface-container-high transition-colors" title="Download PDF Receipt">
                              <span className="material-symbols-outlined text-[18px]">download</span>
                            </button>
                            {ord.status === 'Pending Verification' || ord.status === 'Pending' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={(event) => { event.preventDefault(); event.stopPropagation(); void onReviewOrder?.(ord.id, 'approve'); }}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={(event) => { event.preventDefault(); event.stopPropagation(); void onReviewOrder?.(ord.id, 'reject'); }}
                                  className="px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold hover:bg-red-100 transition-colors"
                                >
                                  Reject
                                </button>
                              </>
                            ) : (
                              <button
                                onClick={() => onCancelOrder(ord.id)}
                                disabled={ord.status === 'Cancelled'}
                                className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                title="Cancel & Restore Stock"
                              >
                                <span className="material-symbols-outlined text-[18px]">undo</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {orders.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-on-surface-variant text-sm">No orders yet.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* ── TAB: INVENTORY ── */}
        {activeNav === 'inventory' && (
          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-margin-desktop shadow-sm">
            <div className="flex flex-wrap justify-between items-center gap-3 mb-stack-md">
              <div>
                <h3 className="text-headline-sm font-bold text-on-surface">Product Catalog</h3>
                <p className="text-xs text-on-surface-variant">Manage live products, prices and stock</p>
              </div>
              <div className="flex gap-2 flex-wrap">
                <label className="cursor-pointer bg-surface-container border border-outline-variant text-on-surface px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 hover:bg-surface-container-high transition-colors">
                  <span className="material-symbols-outlined text-base">upload_file</span>
                  <span>Import CSV</span>
                  <input ref={csvImportRef} type="file" accept=".csv" className="hidden" onChange={handleCSVImport} />
                </label>
                <button
                  onClick={openAddModal}
                  className="bg-primary text-on-primary px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-base">add</span>
                  <span>Add Product</span>
                </button>
                <button
                  onClick={openInStoreSaleModal}
                  className="bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-base">point_of_sale</span>
                  <span>Record In-Store Sale</span>
                </button>
              </div>
            </div>

            {/* Filter Pills */}
            <div className="flex gap-2 mb-4 flex-wrap">
              <button
                onClick={() => setInventoryFilter('all')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  inventoryFilter === 'all'
                    ? 'bg-primary text-on-primary shadow-sm'
                    : 'bg-surface-container border border-outline-variant/50 text-on-surface hover:bg-surface-container-high'
                }`}
              >
                All Products ({products.length})
              </button>
              <button
                onClick={() => setInventoryFilter('active')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  inventoryFilter === 'active'
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'bg-surface-container border border-outline-variant/50 text-on-surface hover:bg-surface-container-high'
                }`}
              >
                Active Storefront ({products.filter((p) => p.is_active !== false && Number(p.stockQuantity ?? 0) > 0).length})
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-outline-variant/40 text-on-surface-variant font-bold text-xs uppercase tracking-wider">
                    <th className="py-3 px-4">Item</th>
                    <th className="py-3 px-4">Brand</th>
                    <th className="py-3 px-4">Price (MWK)</th>
                    <th className="py-3 px-4">Specs</th>
                    <th className="py-3 px-4">Featured</th>
                    <th className="py-3 px-4">Stock</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {products
                    .filter((p) => {
                      if (Number(p.stockQuantity ?? 0) <= 0) return false;
                      if (p.is_active === false) return false;
                      if (inventoryFilter === 'active') return p.is_active !== false;
                      return true;
                    })
                    .map((p) => {
                      const qty = Number(p.stockQuantity ?? 0);
                      const isLow = qty > 0 && qty <= LOW_STOCK_THRESHOLD;
                      const isOut = qty <= 0;
                      const brokenImg = hasBrokenImage(p);
                      const isInactive = p.is_active === false;

                      return (
                        <tr
                          key={p.id}
                          className={`border-b border-outline-variant/20 transition-colors ${
                            isInactive
                              ? 'bg-slate-100/70 dark:bg-slate-900/40 opacity-75'
                              : brokenImg
                              ? 'bg-red-50/40'
                              : 'hover:bg-surface-container-low'
                          }`}
                        >
                          <td className="py-3.5 px-4 font-bold text-on-surface">
                            <div className="flex items-center gap-3">
                              <div className="relative shrink-0">
                                {p.image && !brokenImg ? (
                                  <img
                                    src={p.image}
                                    alt=""
                                    loading="lazy"
                                    className="w-10 h-10 object-contain rounded border border-outline-variant/30 p-1 bg-white"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded border border-red-300 bg-red-50 flex items-center justify-center" title="Broken image — blob URL only visible on uploader's device">
                                    <span className="material-symbols-outlined text-red-500 text-[18px]">broken_image</span>
                                  </div>
                                )}
                                {brokenImg && (
                                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full flex items-center justify-center" title="Blob URL — broken on other devices">
                                    <span className="text-white text-[8px] font-black">!</span>
                                  </span>
                                )}
                              </div>
                              <div>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span>{p.name}</span>
                                  {brokenImg && (
                                    <span className="text-[9px] font-black bg-red-100 text-red-700 border border-red-200 px-1.5 py-0.5 rounded uppercase tracking-wide">Fix Image</span>
                                  )}
                                </div>
                                <div className="text-[11px] font-medium text-primary mt-0.5">{p.category || 'Uncategorized'}</div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-medium text-on-surface-variant">{p.brand}</td>
                          <td className="py-3.5 px-4 font-bold text-primary">{p.formattedPrice}</td>
                          <td className="py-3.5 px-4 text-xs text-on-surface-variant">{getProductSpecSummary(p, 2).join(' | ') || '—'}</td>
                          <td className="py-3.5 px-4">
                            <span className={`text-xs font-bold px-2 py-0.5 rounded ${p.is_featured ? 'bg-primary-fixed text-on-primary-fixed' : 'bg-surface-container text-on-surface-variant'}`}>
                              {p.is_featured ? 'Home page' : '—'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className={`font-bold text-xs px-2.5 py-1 rounded-full ${
                              isOut ? 'bg-red-100 text-red-700' :
                              isLow ? 'bg-amber-100 text-amber-700' :
                              'bg-emerald-100 text-emerald-700'
                            }`}>
                              {isOut ? 'Out of Stock' : `${qty} units${isLow ? ' ⚠️' : ''}`}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => openEditModal(p)}
                                className="px-3 py-1.5 bg-primary/10 border border-primary/20 text-primary rounded-lg text-xs font-bold hover:bg-primary/20 transition-colors flex items-center gap-1"
                                title="Edit Product"
                              >
                                <span className="material-symbols-outlined text-[14px]">edit</span>
                                Edit
                              </button>
                              <button
                                onClick={() => setDeleteConfirm(p)}
                                className="px-3 py-1.5 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs font-bold hover:bg-red-100 transition-colors flex items-center gap-1"
                                title="Delete Product"
                              >
                                <span className="material-symbols-outlined text-[14px]">delete</span>
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  {products.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-on-surface-variant text-sm">
                        No products yet. Click "Add Product" to get started.
                      </td>
                    </tr>
                  )}
                  {products.some(hasBrokenImage) && (
                    <tr>
                      <td colSpan={7} className="pt-4 pb-1 px-4">
                        <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm">
                          <span className="material-symbols-outlined text-red-600 text-[20px] shrink-0 mt-0.5">broken_image</span>
                          <div>
                            <p className="font-bold text-red-800">⚠️ {products.filter(hasBrokenImage).length} product(s) have broken blob: image URLs</p>
                            <p className="text-xs text-red-600 mt-0.5">These images only exist in the browser that uploaded them and are invisible to all other devices. Click <strong>Edit</strong> on each flagged product and re-upload its image using the Upload Images button.</p>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── TAB: ORDERS ── */}
        {activeNav === 'orders' && (
          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-margin-desktop shadow-sm">
            <div className="flex justify-between items-center mb-stack-md flex-wrap gap-3">
              <div>
                <h3 className="text-headline-sm font-bold text-on-surface">All Store Orders</h3>
                <p className="text-xs text-on-surface-variant">Filter, inspect and manage purchases</p>
              </div>
              <button
                onClick={() => exportCSV(orders.map((o) => ({
                  'Order ID': o.id, Customer: o.customerName, Product: o.product,
                  Total: o.total, Status: o.status, Date: o.date || '',
                  Phone: o.phoneNumber || '', District: o.district || '',
                  'Payment Method': o.paymentMethod || '',
                })), 'orders.csv')}
                className="flex items-center gap-2 bg-secondary-container text-on-secondary-container px-4 py-2 rounded-xl text-xs font-bold"
              >
                <span className="material-symbols-outlined text-[16px]">download</span>
                Export CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-outline-variant/40 text-on-surface-variant font-bold text-xs uppercase tracking-wider">
                    <th className="py-3 px-4">Order Ref</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4">Total</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Payment Proof</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((ord) => (
                    <tr key={ord.id} className="border-b border-outline-variant/20 hover:bg-surface-container-low transition-colors">
                      <td className="py-3.5 px-4 font-bold text-primary">{ord.id}</td>
                      <td className="py-3.5 px-4 font-medium text-on-surface">{ord.customerName}</td>
                      <td className="py-3.5 px-4 text-on-surface-variant"><div>{ord.product}</div><span className={`text-[10px] font-bold uppercase ${ord.source === 'in_store' ? 'text-emerald-700' : 'text-primary'}`}>{ord.source === 'in_store' ? 'In-store' : 'Online'}</span>{ord.referral_code && <span className="ml-2 text-[10px] font-bold uppercase text-secondary" title={ord.referrer_id ? 'Credited to a member' : 'Code not matched to a member'}>Ref {ord.referral_code}</span>}</td>
                      <td className="py-3.5 px-4 font-bold text-on-surface">{ord.formattedTotal}</td>
                      <td className="py-3.5 px-4 text-xs text-on-surface-variant">{ord.date || 'Today'}</td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={ord.status} />
                      </td>
                      <td className="py-3.5 px-4">
                        {ord.source === 'in_store' ? <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2 py-1 rounded-md text-xs font-bold"><span className="material-symbols-outlined text-[14px]">storefront</span>Paid in store</span> : (ord.payment_proof_path || ord.paymentProofUrl) ? (
                          <span className="inline-flex flex-col items-start gap-1">
                            <button
                              type="button"
                              onClick={() => openPaymentProof(ord).catch((error) => onNotify?.(`⚠️ ${friendlyError(error)}`))}
                              className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 px-2 py-1 rounded-md text-xs font-bold hover:bg-blue-100 transition-colors"
                            >
                            <span className="material-symbols-outlined text-[14px]">visibility</span>
                              View Proof
                            </button>
                            {ord.payment_reference && <span className="text-[10px] font-mono text-on-surface-variant" title="Transaction ID: check it in your Airtel / Mpamba / bank statement">Txn {ord.payment_reference}</span>}
                            {ord.payment_recipient?.accountNumber && <span className="text-[10px] text-on-surface-variant">Paid to {ord.payment_recipient.label} {ord.payment_recipient.accountNumber}</span>}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-700 px-2 py-1 rounded-md text-xs font-bold">
                            <span className="material-symbols-outlined text-[14px]">pending</span>
                            Awaiting
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-2 flex-wrap">
                          <button type="button" onClick={(event) => { event.preventDefault(); event.stopPropagation(); handleDownloadReceipt(ord); }} className="p-2 rounded-lg bg-surface-container border border-outline-variant/50 text-on-surface hover:bg-surface-container-high transition-colors" title="Download PDF Receipt">
                            <span className="material-symbols-outlined text-[18px]">download</span>
                          </button>
                          {ord.status === 'Pending Verification' || ord.status === 'Pending' ? (
                            <>
                              <button
                                type="button"
                                onClick={(event) => { event.preventDefault(); event.stopPropagation(); void onReviewOrder?.(ord.id, 'approve'); }}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={(event) => { event.preventDefault(); event.stopPropagation(); void onReviewOrder?.(ord.id, 'reject'); }}
                                className="px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold hover:bg-red-100 transition-colors"
                              >
                                Reject
                              </button>
                            </>
                          ) : (
                            <button
                              onClick={() => onCancelOrder(ord.id)}
                              disabled={ord.status === 'Cancelled'}
                              className="px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold hover:bg-red-100 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Cancel
                            </button>
                          )}
                          {isOwner && <button
                            onClick={() => setOrderDeleteConfirm(ord)}
                            className="px-3 py-1.5 rounded-lg bg-surface-container border border-outline-variant text-on-surface text-xs font-bold hover:bg-surface-container-high transition-colors"
                          >
                            Delete
                          </button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {orders.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-on-surface-variant text-sm">No orders yet.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeNav === 'customers' && (
          <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-margin-desktop shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-headline-sm font-bold text-on-surface">Customer Directory</h3>
                <p className="text-xs text-on-surface-variant">Unique customers derived from live orders</p>
              </div>
              <button onClick={() => exportCSV(stats.customers.map((customer) => ({
                Name: customer.name, Phone: customer.phone, District: customer.district,
                'Order Count': customer.orders.length,
                'Total Spent': customer.orders.reduce((sum, order) => sum + Number(order.total || 0), 0),
                'Most Recent Order': customer.orders.map((order) => order.date).sort().slice(-1)[0] || '',
              })), 'customers.csv')} className="flex items-center gap-2 bg-secondary-container text-on-secondary-container px-4 py-2 rounded-xl text-xs font-bold">
                <span className="material-symbols-outlined text-[16px]">download</span> Export CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead><tr className="border-b border-outline-variant/40 text-on-surface-variant text-xs uppercase"><th className="py-3 px-4">Name</th><th className="py-3 px-4">Phone</th><th className="py-3 px-4">District</th><th className="py-3 px-4">Orders</th><th className="py-3 px-4">Total Spent</th><th className="py-3 px-4">Latest Order</th></tr></thead>
                <tbody>{stats.customers.map((customer) => {
                  const totalSpent = customer.orders.reduce((sum, order) => sum + Number(order.total || 0), 0);
                  const latestOrder = customer.orders.map((order) => order.date).sort().slice(-1)[0] || '';
                  return <tr key={customer.phone || customer.name} className="border-b border-outline-variant/20"><td className="py-3 px-4 font-bold">{customer.name}</td><td className="py-3 px-4">{customer.phone || '—'}</td><td className="py-3 px-4">{customer.district || '—'}</td><td className="py-3 px-4">{customer.orders.length}</td><td className="py-3 px-4 font-bold">{settings.currencyCode} {totalSpent.toLocaleString()}</td><td className="py-3 px-4">{latestOrder || '—'}</td></tr>;
                })}</tbody>
              </table>
              {!stats.customers.length && <p className="py-8 text-center text-sm text-on-surface-variant">No customers yet.</p>}
            </div>
          </div>
        )}

        {/* ── TAB: MEMBERS & REFERRALS ── */}
        {activeNav === 'members' && (
          <MembersPanel orders={orders} currencyCode={settings.currencyCode} />
        )}

        {/* ── TAB: WEBSITE CONTENT ── */}
        {activeNav === 'content' && (
          <ContentManager products={products} onNotify={onNotify} />
        )}

        {/* ── TAB: SETTINGS ── */}
        {activeNav === 'settings' && isOwner && (
          <div className="space-y-6 max-w-3xl">

            <StoreSettingsEditor onNotify={onNotify} />
            <AuditLogPanel />

            {/* Data & Export */}
            <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-margin-desktop shadow-sm">
              <h3 className="text-headline-sm font-bold text-on-surface mb-1">Data &amp; Export</h3>
              <p className="text-xs text-on-surface-variant mb-4">Download live data from your store</p>
              <div className="space-y-3">
                <button
                  onClick={() => exportCSV(orders.map((o) => ({
                    'Order ID': o.id, Customer: o.customerName, Product: o.product,
                    Total: o.total, Status: o.status, Date: o.date || '',
                    Phone: o.phoneNumber || '', District: o.district || '',
                    'Payment Method': o.paymentMethod || '',
                  })), 'orders.csv')}
                  className="w-full flex items-center gap-3 bg-secondary-container/60 text-on-secondary-container px-4 py-3 rounded-xl text-sm font-bold hover:brightness-95 transition-all"
                >
                  <span className="material-symbols-outlined text-[20px]">download</span>
                  <div className="text-left">
                    <div>Export All Orders (CSV)</div>
                    <div className="text-xs font-normal opacity-70">{orders.length} orders total</div>
                  </div>
                </button>
                <button
                  onClick={() => exportCSV(products.map((p) => ({
                    ID: p.id, Name: p.name, Brand: p.brand,
                    Category: p.category || '', Price: p.price,
                    Stock: p.stockQuantity ?? 0, Featured: p.is_featured ? 'Yes' : 'No',
                    Status: p.stockStatus || '',
                  })), 'products.csv')}
                  className="w-full flex items-center gap-3 bg-primary/10 text-primary px-4 py-3 rounded-xl text-sm font-bold hover:brightness-95 transition-all"
                >
                  <span className="material-symbols-outlined text-[20px]">inventory_2</span>
                  <div className="text-left">
                    <div>Export Product Catalog (CSV)</div>
                    <div className="text-xs font-normal opacity-70">{products.length} products total</div>
                  </div>
                </button>
                <button
                  onClick={() => exportCSV(stats.customers.map((c) => ({
                    Name: c.name,
                    'Orders Count': c.orders.length,
                    'Total Spent': c.orders.reduce((acc, o) => acc + (o.total || 0), 0),
                    Phone: c.orders[0]?.phoneNumber || '',
                    District: c.orders[0]?.district || '',
                    'Last Payment': c.orders[0]?.paymentMethod || '',
                  })), 'customers.csv')}
                  className="w-full flex items-center gap-3 bg-surface-container border border-outline-variant text-on-surface px-4 py-3 rounded-xl text-sm font-bold hover:bg-surface-container-high transition-all"
                >
                  <span className="material-symbols-outlined text-[20px]">group</span>
                  <div className="text-left">
                    <div>Export Customer Directory (CSV)</div>
                    <div className="text-xs font-normal opacity-70">{stats.customers.length} unique customers</div>
                  </div>
                </button>
              </div>
            </div>

            {/* Admin User Management Section */}
            <div className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 p-margin-desktop shadow-sm">
              <h3 className="text-headline-sm font-bold text-on-surface mb-1">Admin User Management</h3>
              <p className="text-xs text-on-surface-variant mb-4">Create or remove authorized administrator accounts</p>

              <form onSubmit={handleCreateAdminUser} className="space-y-3 mb-6 bg-surface-container-low p-4 rounded-xl border border-outline-variant/30">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-1">New User Email</label>
                    <input
                      type="email"
                      required
                      value={newUserEmail}
                      onChange={(e) => setNewUserEmail(e.target.value)}
                      placeholder="admin@example.com"
                      className="w-full p-2.5 rounded-xl border border-outline-variant bg-white text-on-surface text-xs focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-1">Name</label>
                    <input type="text" required value={newUserName} onChange={(e) => setNewUserName(e.target.value)} placeholder="Staff member name" className="w-full p-2.5 rounded-xl border border-outline-variant bg-white text-on-surface text-xs focus:outline-none focus:ring-2 focus:ring-primary" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-1">Password</label>
                    <input
                      type="password"
                      required
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      minLength={12}
                      autoComplete="new-password"
                      placeholder="12+ characters, letters and numbers"
                      className="w-full p-2.5 rounded-xl border border-outline-variant bg-white text-on-surface text-xs focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-on-surface mb-1">Role</label>
                    <select value={newUserRole} onChange={(e) => setNewUserRole(e.target.value as AdminRole)} className="w-full p-2.5 rounded-xl border border-outline-variant bg-white text-on-surface text-xs"><option value="staff">Staff</option><option value="owner">Owner</option></select>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={manageUserLoading}
                  className="w-full bg-primary text-on-primary font-bold py-2.5 rounded-xl text-xs hover:brightness-110 active:scale-98 transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px]">person_add</span>
                  <span>{manageUserLoading ? 'Creating User…' : 'Create Admin Account'}</span>
                </button>
              </form>

              <div className="space-y-2">
                <h4 className="text-xs font-bold text-on-surface-variant uppercase tracking-wider mb-2">Existing Admin Accounts</h4>
                {adminUsers.length === 0 ? (
                  <p className="text-xs text-on-surface-variant italic">No secondary admin users configured.</p>
                ) : (
                  adminUsers.map((user) => (
                    <div key={user.user_id} className="flex items-center justify-between p-3 bg-surface-container rounded-xl border border-outline-variant/20">
                      <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-primary text-[18px]">admin_panel_settings</span>
                        <span className="text-xs font-bold text-on-surface">{user.name || user.email} <span className="text-[10px] uppercase text-on-surface-variant">({user.role || 'staff'})</span></span>
                      </div>
                      <div className="flex items-center gap-2">
                      {resetUserId === user.user_id && <input type="password" minLength={12} value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} placeholder="New password" className="w-28 p-1.5 rounded-lg border text-xs" />}
                      <button onClick={() => resetUserId === user.user_id ? handleResetAdminPassword(user.user_id) : setResetUserId(user.user_id)} disabled={manageUserLoading} className="text-primary p-1 rounded hover:bg-primary/10 disabled:opacity-50" title="Reset password"><span className="material-symbols-outlined text-[18px]">key</span></button>
                      <button
                        onClick={() => handleDeleteAdminUser(user.user_id)}
                        disabled={manageUserLoading}
                        className="text-red-600 hover:text-red-800 p-1 rounded hover:bg-red-50 transition-colors disabled:opacity-50"
                        title="Delete User"
                      >
                        <span className="material-symbols-outlined text-[18px]">delete</span>
                      </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>
        )}
      </main>

      {/* ══════════════════════════════════════════
          ADD / EDIT PRODUCT MODAL
      ══════════════════════════════════════════ */}
      {showProductModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-2xl w-full max-w-[calc(100vw-2rem)] sm:max-w-3xl p-6 shadow-2xl relative max-h-[calc(100vh-3rem)] overflow-y-auto">
            <button onClick={closeProductModal} className="absolute top-4 right-4 text-on-surface-variant hover:text-on-surface">
              <span className="material-symbols-outlined">close</span>
            </button>

            <h3 className="text-headline-md font-bold text-on-surface mb-1">
              {editingProduct ? `Edit: ${editingProduct.name}` : 'Add New Catalog Item'}
            </h3>
            <p className="text-xs text-on-surface-variant mb-4">
              {editingProduct ? 'Update this product — changes sync immediately to the storefront.' : 'Add a product to the store. It appears on the website as soon as you publish it.'}
            </p>

            <form onSubmit={handleSaveProduct} className="space-y-4">
              <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/50">
                <label className="block text-sm font-bold text-on-surface mb-1">Item Name</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Impact Stemcells (12 sachets)"
                  className="w-full bg-surface-container-low border border-outline-variant rounded-lg p-3 text-base text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/50 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-on-surface mb-1" htmlFor="product-brand">Brand / maker</label>
                  <input
                    id="product-brand"
                    type="text"
                    list="product-brand-options"
                    value={form.brand}
                    onChange={(e) => setForm((f) => ({ ...f, brand: e.target.value as Brand }))}
                    placeholder="e.g. ImpactLife"
                    className="w-full bg-surface-container-low border border-outline-variant rounded-lg p-3 text-base text-on-surface focus:outline-none"
                  />
                  <datalist id="product-brand-options">
                    {Array.from(new Set<Brand>(products.map((product) => product.brand).filter(Boolean))).sort().map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-sm font-bold text-on-surface mb-1">Price (MWK)</label>
                  <input
                    type="number"
                    required
                    value={form.price}
                    onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                    className="w-full bg-surface-container-low border border-outline-variant rounded-lg p-3 text-base text-on-surface focus:outline-none"
                  />
                </div>
              </div>

              <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/50 grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-bold text-on-surface mb-1">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => handleCategoryChange(e.target.value as ProductCategory)}
                    className="w-full bg-surface-container-low border border-outline-variant rounded-lg p-3 text-base text-on-surface focus:outline-none"
                  >
                    {Array.from(new Set<string>([...PRODUCT_CATEGORIES, form.category])).map((category) => (
                      <option key={category} value={category}>{category}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <label className="flex items-center gap-2 pb-3 text-sm font-bold text-on-surface cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isFeatured}
                      onChange={(e) => setForm((f) => ({ ...f, isFeatured: e.target.checked }))}
                      className="h-5 w-5 accent-primary"
                    />
                    Feature on home page
                  </label>
                </div>
                <div>
                  <label className="block text-sm font-bold text-on-surface mb-1">Stock Status</label>
                  <select
                    value={form.stockStatus}
                    onChange={(e) => setForm((f) => ({ ...f, stockStatus: e.target.value as any }))}
                    className="w-full bg-surface-container-low border border-outline-variant rounded-lg p-3 text-base text-on-surface focus:outline-none"
                  >
                    <option value="In Stock">In Stock</option>
                    <option value="Out of Stock">Out of Stock</option>
                    <option value="Pre-order">Pre-order</option>
                  </select>
                </div>
              </div>

              <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/50">
                <label className="block text-sm font-bold text-on-surface mb-1">Badge (optional)</label>
                <input type="text" value={form.badge} onChange={(e) => setForm((f) => ({ ...f, badge: e.target.value }))} placeholder="e.g. New Arrival" className="w-full bg-surface-container-low border border-outline-variant rounded-lg p-3 text-base text-on-surface focus:outline-none" />
              </div>

              <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/50 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-on-surface">Product details</h4>
                    <p className="text-[11px] text-on-surface-variant">Copy these from the pack: ingredients, pack size, how to use. Empty rows are ignored.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, specs: [...f.specs, { id: `spec-${Date.now()}`, label: '', value: '' }] }))}
                    className="inline-flex items-center gap-1 rounded-lg bg-primary text-on-primary px-3 py-2 text-xs font-bold hover:brightness-110"
                  >
                    <span className="material-symbols-outlined text-[16px]">add</span>
                    Add Detail
                  </button>
                </div>
                {form.specs.length === 0 && (
                  <p className="rounded-lg border border-dashed border-outline-variant p-4 text-center text-sm text-on-surface-variant">No specifications added yet.</p>
                )}
                <div className="space-y-2">
                  {form.specs.map((spec, index) => (
                    <div key={spec.id} className="grid grid-cols-[1fr_1.4fr_auto] items-center gap-2">
                      <input
                        type="text"
                        value={spec.label}
                        onChange={(e) => setForm((f) => ({ ...f, specs: f.specs.map((entry) => entry.id === spec.id ? { ...entry, label: e.target.value } : entry) }))}
                        placeholder="Label"
                        aria-label="Specification label"
                        className="w-full bg-surface-container-low border border-outline-variant rounded-lg p-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                      <input
                        type="text"
                        value={spec.value}
                        onChange={(e) => setForm((f) => ({ ...f, specs: f.specs.map((entry) => entry.id === spec.id ? { ...entry, value: e.target.value } : entry) }))}
                        placeholder="Value"
                        aria-label="Specification value"
                        className="w-full bg-surface-container-low border border-outline-variant rounded-lg p-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                      <div className="flex items-center gap-1">
                        <button type="button" disabled={index === 0} onClick={() => setForm((f) => {
                          const specs = [...f.specs];
                          [specs[index - 1], specs[index]] = [specs[index], specs[index - 1]];
                          return { ...f, specs };
                        })} className="rounded-md p-1.5 text-on-surface-variant hover:bg-surface-container disabled:opacity-30" aria-label="Move specification up">
                          <span className="material-symbols-outlined text-[18px]">arrow_upward</span>
                        </button>
                        <button type="button" disabled={index === form.specs.length - 1} onClick={() => setForm((f) => {
                          const specs = [...f.specs];
                          [specs[index], specs[index + 1]] = [specs[index + 1], specs[index]];
                          return { ...f, specs };
                        })} className="rounded-md p-1.5 text-on-surface-variant hover:bg-surface-container disabled:opacity-30" aria-label="Move specification down">
                          <span className="material-symbols-outlined text-[18px]">arrow_downward</span>
                        </button>
                        <button type="button" onClick={() => setForm((f) => ({ ...f, specs: f.specs.filter((entry) => entry.id !== spec.id) }))} className="rounded-md p-1.5 text-error hover:bg-red-50" aria-label="Remove specification">
                          <span className="material-symbols-outlined text-[18px]">delete</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/50 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-bold text-on-surface mb-1">
                    Stock Quantity
                    {form.stockQuantity <= 0 && (
                      <span className="ml-2 text-error font-bold">⚠ 0 = Out of Stock</span>
                    )}
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.stockQuantity}
                    onChange={(e) => setForm((f) => ({ ...f, stockQuantity: Number(e.target.value || 0) }))}
                    className={`w-full border rounded-lg p-3 text-base text-on-surface focus:outline-none focus:ring-2 focus:ring-primary ${
                      form.stockQuantity <= 0
                        ? 'bg-red-50 border-red-400 text-error font-bold'
                        : 'bg-surface-container-low border-outline-variant'
                    }`}
                  />
                  <p className="text-[11px] text-on-surface-variant mt-1">
                    Set to 1 or more to show as In Stock.
                  </p>
                </div>
              </div>

              {/* Image upload — uploads to Supabase Storage */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <label className="block text-xs font-bold text-on-surface">Add Photos (uploaded to cloud)</label>
                  <label className="inline-flex items-center justify-center cursor-pointer rounded-xl bg-surface-container border border-outline-variant px-4 py-2 text-sm font-bold text-on-surface shadow-sm hover:bg-surface-container-high transition-colors">
                    <input type="file" accept="image/*" multiple className="hidden" onChange={handleImageFilesChange} />
                    {isUploadingImages ? (
                      <span className="flex items-center gap-2">
                        <span className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                        Uploading…
                      </span>
                    ) : 'Upload Images'}
                  </label>
                </div>
                {form.galleryImages.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {form.galleryImages.map((src, idx) => (
                      <div key={`${src}-${idx}`} className={`relative rounded-2xl overflow-hidden border bg-white ${
                        isBlobUrl(src) ? 'border-red-400' : 'border-outline-variant'
                      }`}>
                        {isBlobUrl(src) ? (
                          <div className="h-24 w-full flex flex-col items-center justify-center bg-red-50 gap-1">
                            <span className="material-symbols-outlined text-red-500 text-[28px]">broken_image</span>
                            <span className="text-[9px] font-bold text-red-600 text-center px-2">Local only — re-upload</span>
                          </div>
                        ) : (
                          <img src={src} alt={`Upload ${idx + 1}`} loading="lazy" className="h-24 w-full object-cover" />
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(idx)}
                          className="absolute top-2 right-2 rounded-full bg-black/70 text-white w-6 h-6 flex items-center justify-center text-[12px]"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/50">
                <label className="block text-sm font-bold text-on-surface mb-1">Short Description</label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  rows={3}
                  placeholder="What the product is and what is in it. Describe it honestly; don't claim it treats or cures any illness."
                  className="w-full bg-surface-container-low border border-outline-variant rounded-lg p-3 text-base text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <ClaimWarning text={form.description} />
              </div>

              <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/50">
                <label className="block text-sm font-bold text-on-surface mb-1">How to use &amp; safety notes</label>
                <textarea
                  value={form.warrantyText}
                  onChange={(e) => setForm((f) => ({ ...f, warrantyText: e.target.value }))}
                  rows={4}
                  placeholder="e.g. Mix one sachet in a glass of water once a day. Not for children, or for pregnant or breastfeeding women. Talk to your doctor if you take any medicine."
                  className="w-full bg-surface-container-low border border-outline-variant rounded-lg p-3 text-base text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <ClaimWarning text={form.warrantyText} />
                <p className="text-[11px] text-on-surface-variant mt-1">Shown in the "How to Use &amp; Safety" tab on the product page.</p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-4">
                <button
                  type="button"
                  onClick={closeProductModal}
                  className="flex-1 border border-outline-variant bg-surface-container-low text-on-surface py-3.5 rounded-xl font-bold text-base hover:bg-surface-container transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploadingImages}
                  className="flex-1 bg-primary text-on-primary py-3.5 rounded-xl font-bold text-base hover:brightness-110 shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isUploadingImages ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Uploading image…
                    </span>
                  ) : editingProduct ? 'Save Changes' : 'Publish Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          DELETE CONFIRMATION DIALOG
      ══════════════════════════════════════════ */}
      {cropQueue && (
        <CropEditor
          src={cropQueue.src}
          onApply={(crop) => { void finishCropFile(cropQueue.files[cropQueue.index], crop); }}
          onSkip={() => { void finishCropFile(cropQueue.files[cropQueue.index]); }}
          onCancel={() => { URL.revokeObjectURL(cropQueue.src); setCropQueue(null); }}
        />
      )}
      {orderDeleteConfirm && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-2xl max-w-md w-full p-6 shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center"><span className="material-symbols-outlined text-red-600">delete_forever</span></div>
              <div><h3 className="font-bold text-on-surface">Remove this order?</h3><p className="text-xs text-on-surface-variant">This action cannot be undone.</p></div>
            </div>
            <p className="text-sm text-on-surface-variant mb-6">Order <strong className="text-on-surface">{orderDeleteConfirm.id}</strong> for <strong className="text-on-surface">{orderDeleteConfirm.customerName || 'this customer'}</strong> will be permanently removed.</p>
            <div className="flex gap-2">
              <button onClick={() => setOrderDeleteConfirm(null)} className="flex-1 border border-outline-variant text-on-surface py-2.5 rounded-xl font-bold text-sm hover:bg-surface-container">Keep Order</button>
              <button onClick={() => { void handleConfirmDeleteOrder(orderDeleteConfirm.id); setOrderDeleteConfirm(null); }} className="flex-1 bg-red-600 text-white py-2.5 rounded-xl font-bold text-sm hover:bg-red-700">Remove Order</button>
            </div>
          </div>
        </div>
      )}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-2xl max-w-sm w-full p-6 shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
                <span className="material-symbols-outlined text-red-600">delete_forever</span>
              </div>
              <div>
                <h3 className="font-bold text-on-surface">Delete Product?</h3>
                <p className="text-xs text-on-surface-variant">This action cannot be undone</p>
              </div>
            </div>
            <p className="text-sm text-on-surface-variant mb-6">
              Are you sure you want to delete <strong className="text-on-surface">"{deleteConfirm.name}"</strong>? This will permanently remove it from the system and it cannot be undone.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="flex-1 border border-outline-variant text-on-surface py-2.5 rounded-xl font-bold text-sm hover:bg-surface-container"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  onDeleteProduct(deleteConfirm.id);
                  setDeleteConfirm(null);
                }}
                className="flex-1 bg-red-600 text-white py-2.5 rounded-xl font-bold text-sm hover:bg-red-700"
              >
                Delete Product
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════
          STOCK QUICK UPDATE MODAL (now controlled)
      ══════════════════════════════════════════ */}
      {showStockModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button onClick={() => setShowStockModal(false)} className="absolute top-4 right-4 text-on-surface-variant hover:text-on-surface">
              <span className="material-symbols-outlined">close</span>
            </button>
            <h3 className="text-headline-md font-bold text-on-surface mb-1">Quick Stock Update</h3>
            <p className="text-xs text-on-surface-variant mb-4">Update unit quantities for active inventory items.</p>
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {products.map((p) => (
                <div key={p.id} className="flex justify-between items-center p-2.5 bg-surface-container-low rounded-lg">
                  <span className="text-xs font-bold text-on-surface truncate max-w-[180px]">{p.name}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-on-surface-variant">Qty:</span>
                    <input
                      type="number"
                      min="0"
                      value={stockEdits[p.id] ?? Number(p.stockQuantity ?? 0)}
                      onChange={(e) => setStockEdits((prev) => ({ ...prev, [p.id]: Number(e.target.value || 0) }))}
                      className="w-16 bg-white border border-outline-variant rounded p-1 text-xs text-center font-bold"
                    />
                  </div>
                </div>
              ))}
            </div>
            <button
              onClick={handleSaveStockLevels}
              className="w-full bg-primary text-on-primary py-2.5 rounded-xl font-bold text-sm mt-4 hover:brightness-110"
            >
              Save Stock Levels
            </button>
          </div>
        </div>
      )}
      {showInStoreSaleModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleRecordInStoreSale} className="bg-surface-container-lowest border border-outline-variant/60 rounded-2xl max-w-md w-full p-6 shadow-2xl relative space-y-4">
            <button type="button" onClick={() => setShowInStoreSaleModal(false)} className="absolute top-4 right-4 p-2 rounded-full bg-surface-container border border-outline-variant/50 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high"><span className="material-symbols-outlined">close</span></button>
            <div><h3 className="text-headline-md font-bold text-on-surface">Record In-Store Sale</h3><p className="text-sm text-on-surface mt-1">Stock is reduced atomically and a receipt downloads after saving.</p></div>
            <label className="block text-sm font-semibold text-on-surface">Product<select required value={saleProductId} onChange={(event) => { const product = products.find((item) => item.id === event.target.value); setSaleProductId(event.target.value); setSalePrice(product ? String(product.price) : ''); }} className="mt-1 w-full border border-outline-variant bg-surface-container-low rounded-xl px-3 py-2 text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary"><option value="">Select product</option>{products.filter((product) => product.is_active !== false).map((product) => <option key={product.id} value={product.id}>{product.name} — {Number(product.stockQuantity ?? 0)} in stock</option>)}</select></label>
            <div className="grid grid-cols-2 gap-3"><label className="block text-sm font-semibold text-on-surface">Quantity<input required type="number" min="1" step="1" value={saleQuantity} onChange={(event) => setSaleQuantity(event.target.value)} className="mt-1 w-full border border-outline-variant bg-surface-container-low rounded-xl px-3 py-2 text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary" /></label><label className="block text-sm font-semibold text-on-surface">Unit sale price (MWK)<input required type="number" min="0.01" step="0.01" value={salePrice} onChange={(event) => setSalePrice(event.target.value)} className="mt-1 w-full border border-outline-variant bg-surface-container-low rounded-xl px-3 py-2 text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary" /></label></div>
            <label className="block text-sm font-semibold text-on-surface">Customer name (optional)<input type="text" value={saleCustomer} onChange={(event) => setSaleCustomer(event.target.value)} className="mt-1 w-full border border-outline-variant bg-surface-container-low rounded-xl px-3 py-2 text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary" placeholder="Walk-in customer" /></label>
            {selectedSaleProduct && <p className="rounded-xl border border-outline-variant/40 bg-surface-container-low px-3 py-2 text-sm text-on-surface">Catalog price: MWK {selectedSaleProduct.price.toLocaleString()} · Total: MWK {(Number(salePrice || 0) * Number(saleQuantity || 0)).toLocaleString()}</p>}
            {saleError && <p className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">{saleError}</p>}
            <button type="submit" disabled={saleSaving} className="w-full bg-primary text-on-primary py-3 rounded-xl font-bold text-sm disabled:opacity-50 border border-primary/20 shadow-sm hover:bg-primary/90 transition-colors">{saleSaving ? 'Recording sale…' : 'Confirm Sale & Print Receipt'}</button>
          </form>
        </div>
      )}
    </div>
  );
};

// ──────────────────────────────────────────────
// Status Badge helper
// ──────────────────────────────────────────────
const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const map: Record<string, string> = {
    Shipped: 'bg-secondary-container text-on-secondary-container',
    Paid: 'bg-primary-container/20 text-primary',
    Pending: 'bg-amber-100 text-amber-800',
    'Pending Verification': 'bg-amber-100 text-amber-800',
    Rejected: 'bg-red-100 text-red-700',
    Cancelled: 'bg-red-100 text-red-700',
  };
  return (
    <span className={`${map[status] || 'bg-surface-container text-on-surface'} text-xs font-bold px-2.5 py-1 rounded-full inline-block`}>
      {status}
    </span>
  );
};
