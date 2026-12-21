import { supabase } from './supabase';
import { Product, Order } from '../types';

export interface SyncResult {
  success: boolean;
  productsSynced: number;
  ordersSynced: number;
  message: string;
  error?: any;
}

/**
 * Pushes all current products and orders directly to Supabase via standard client REST API.
 */
export async function pushDataToSupabase(
  customProducts?: Product[],
  customOrders?: Order[]
): Promise<SyncResult> {
  const productsToPush = customProducts || [];
  const ordersToPush = customOrders || [];

  if (productsToPush.length === 0 && ordersToPush.length === 0) {
    return {
      success: true,
      productsSynced: 0,
      ordersSynced: 0,
      message: 'No products or orders were available to sync to Supabase.',
    };
  }

  try {
    // Format products for database schema
    const formattedProducts = productsToPush.map((p) => ({
      id: p.id,
      name: p.name,
      brand: p.brand,
      price: p.price,
      formattedPrice: p.formattedPrice,
      ram: p.ram || null,
      ssd: p.ssd || null,
      cpu: p.cpu || null,
      screen: p.screen || null,
      condition: p.condition || 'New',
      badge: p.badge || null,
      specs: p.specs || p.specifications || {},
      image: p.image || null,
      galleryImages: p.galleryImages || [],
      description: p.description || null,
      stockStatus: p.stockStatus || 'In Stock',
      stockQuantity: p.stockQuantity ?? 0,       // Bug #28 fix: was omitted
      rating: p.rating || 5.0,
      reviewsCount: p.reviewsCount || 1,
      category: p.category || 'Uncategorized',
      is_active: p.is_active !== false,          // Bug #28 fix: was omitted
    }));

    // Upsert products
    const { error: prodErr } = await supabase
      .from('products')
      .upsert(formattedProducts, { onConflict: 'id' });

    if (prodErr) {
      if (prodErr.code === '42P01') {
        return {
          success: false,
          productsSynced: 0,
          ordersSynced: 0,
          message:
            "Supabase tables 'products' or 'orders' do not exist yet. Please run the SQL schema script in your Supabase SQL Editor first!",
          error: prodErr,
        };
      }
      return {
        success: false,
        productsSynced: 0,
        ordersSynced: 0,
        message: `Failed pushing products to Supabase: ${prodErr.message}`,
        error: prodErr,
      };
    }

    // Format orders for database schema
    const formattedOrders = ordersToPush.map((o) => ({
      id: o.id,
      customerName: o.customerName,
      product: o.product,
      productId: o.productId || null,
      total: o.total,
      formattedTotal: o.formattedTotal,
      status: o.status,
      date: o.date,
      phoneNumber: o.phoneNumber || null,
      district: o.district || null,
      paymentMethod: o.paymentMethod || null,
      paymentProofUrl: o.paymentProofUrl || null,
      source: o.source || 'online',
      original_catalog_price: o.originalCatalogPrice || null,
    }));

    // Upsert orders
    const { error: orderErr } = await supabase
      .from('orders')
      .upsert(formattedOrders, { onConflict: 'id' });

    if (orderErr) {
      return {
        success: true,
        productsSynced: formattedProducts.length,
        ordersSynced: 0,
        message: `Products pushed successfully (${formattedProducts.length} items), but orders sync noted: ${orderErr.message}`,
        error: orderErr,
      };
    }

    return {
      success: true,
      productsSynced: formattedProducts.length,
      ordersSynced: formattedOrders.length,
      message: `Successfully pushed ${formattedProducts.length} products and ${formattedOrders.length} orders directly to Supabase!`,
    };
  } catch (err: any) {
    return {
      success: false,
      productsSynced: 0,
      ordersSynced: 0,
      message: `Unexpected error during Supabase sync: ${err?.message || err}`,
      error: err,
    };
  }
}
