export type ViewMode = 'home' | 'products' | 'product-detail' | 'admin';
export type AdminRole = 'owner' | 'staff';

export type Brand = string;
export type ProductCategory = string;

export type ProductSpecs = Record<string, string>;

export interface Product {
  id: string;
  name: string;
  brand: Brand;
  price: number;
  formattedPrice: string;
  ram: string;
  ssd: string;
  cpu?: string;
  screen?: string;
  condition: 'New' | 'Refurbished' | 'Fairly Used';
  badge?: string;
  image: string;
  galleryImages?: string[];
  description?: string;
  stockStatus?: string;
  /** Numeric stock count — drives "Out of Stock" / "Only X left" UI */
  stockQuantity?: number;
  rating?: number;
  reviewsCount?: number;
  created_at?: string;
  salesCount?: number;
  category?: ProductCategory;
  /** Flexible, category-independent specifications stored in products.specs. */
  specs?: ProductSpecs;
  /** Directions for use and safety notes shown on the product detail page (stored in the legacy warrantyText column). */
  warrantyText?: string;
  /** Legacy JSON field retained for transition compatibility. */
  specifications?: Record<string, string>;
  /** Soft-delete flag — false means hidden from storefront but kept for order history */
  is_active?: boolean;
  /** Featured flag — true means prioritized on the Homepage Featured Products section */
  is_featured?: boolean;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface Order {
  id: string;
  customerName: string;
  product: string;
  /** ID of the product purchased — used for stock restore on cancel */
  productId?: string;
  total: number;
  formattedTotal: string;
  status: 'Shipped' | 'Paid' | 'Pending' | 'Pending Verification' | 'Rejected' | 'Cancelled';
  date: string;
  phoneNumber?: string;
  district?: string;
  paymentMethod?: 'airtel' | 'mpamba' | 'bank' | string;
  paymentProofUrl?: string;
  source?: 'online' | 'in_store' | string;
  originalCatalogPrice?: number;
  /** Referral code used for this order (set or cleared by the database). */
  referral_code?: string | null;
  /** Member credited with the referral. */
  referrer_id?: string | null;
  /** Registered member who placed the order, if signed in. */
  customer_user_id?: string | null;
  /** Items with the prices the database charged: [{ product_id, name, quantity, unit_price }]. */
  items?: Array<{ product_id: string; name: string; quantity: number; unit_price: number }> | null;
  currency?: string;
  /** Transaction ID the customer copied from their payment confirmation. */
  payment_reference?: string | null;
  /** Private storage path of the payment proof (payments/<uuid>.<ext>). */
  payment_proof_path?: string | null;
  /** Account the customer was told to pay, as shown at checkout. */
  payment_recipient?: { label?: string; accountNumber?: string; accountName?: string } | null;
  created_by?: string | null;
  verified_by?: string | null;
  verified_at?: string | null;
}

export interface Member {
  userId: string;
  fullName: string;
  phone?: string | null;
  district?: string | null;
  referralCode: string;
  referredBy?: string | null;
  createdAt?: string;
}

export interface PaymentMethodSetting {
  id: string;
  label: string;
  logoUrl?: string;
  instructions?: string;
  accountLabel?: string;
  accountNumber?: string;
  accountName?: string;
  enabled: boolean;
}

export interface StoreSettings {
  businessName: string;
  heroBadge: string;
  heroTitle: string;
  heroDescription: string;
  addressLines: string[];
  phone: string;
  whatsapp: string;
  email: string;
  logoUrl: string;
  currencyCode: string;
  currencyName: string;
  deliveryZones: string[];
  deliveryPromise: string;
  /** Short trust line shown on the homepage (e.g. "Genuine products from authorised suppliers"). */
  warrantyText: string;
  /** About-the-business text shown on the Business page. */
  aboutText?: string;
  mapsUrl: string;
  paymentMethods: PaymentMethodSetting[];
}

export interface SuccessStory {
  id: string;
  title: string;
  personName: string;
  location?: string;
  story: string;
  imageUrl?: string;
  /** Link to a YouTube, TikTok, Facebook or other video. */
  videoUrl?: string;
  isPublished: boolean;
  sortOrder: number;
  createdAt?: string;
}

export interface WellnessTopic {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  icon?: string;
  imageUrl?: string;
  isPublished: boolean;
  sortOrder: number;
  createdAt?: string;
}

export interface Testimony {
  id: string;
  name: string;
  location?: string;
  message: string;
  rating: number;
  productId?: string | null;
  isApproved: boolean;
  videoUrl?: string;
  addedByAdmin?: boolean;
  createdAt?: string;
}

export interface Faq {
  id: string;
  question: string;
  answer: string;
  isPublished: boolean;
  sortOrder: number;
}
