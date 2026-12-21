import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Routes, Route, useNavigate, useLocation, Navigate, useParams } from 'react-router-dom';
import { ViewMode, Product, CartItem, Order, AdminRole } from './types';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { HomeScreen } from './components/HomeScreen';
import { ProductsScreen } from './components/ProductsScreen';
import { BusinessScreen } from './components/BusinessScreen';
import { SuccessStoriesScreen } from './components/SuccessStoriesScreen';
import { WellnessScreen, WellnessTopicScreen } from './components/WellnessScreen';
import { TestimoniesScreen } from './components/TestimoniesScreen';
import { FaqsScreen } from './components/FaqsScreen';
import { AccountScreen, MemberLoginScreen, RegisterScreen, ResetPasswordScreen } from './components/MemberScreens';
import { rememberReferralCode } from './lib/members';
import { ProductDetailScreen } from './components/ProductDetailScreen';
import { AdminScreen } from './components/AdminScreen';
import { AdminLoginScreen } from './components/AdminLoginScreen';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { ReceiptGenerator } from './components/ReceiptGenerator';
import { supabase, checkSupabaseConnection, restoreProductStock, decrementProductStock } from './lib/supabase';
import { pushDataToSupabase } from './lib/supabaseSync';
import { friendlyError } from './lib/friendlyError';
import { getProductSpecs } from './lib/productSpecs';
import { useStoreSettings } from './lib/storeSettings';
import { preloadReceiptLogo } from './lib/receiptPdf';

const LOW_STOCK_THRESHOLD = 3;

function normalizeProduct(product: Product): Product {
  const name = product.name || 'Unnamed product';
  const category = product.category || 'Uncategorized';
  const specs = getProductSpecs({ ...product, category });
  return {
    ...product,
    specs,
    ram: product.ram || '',
    ssd: product.ssd || '',
    name,
    category,
    formattedPrice: product.formattedPrice || `MWK ${Number(product.price || 0).toLocaleString()}`,
    image: product.image || '/patel-logo.svg',
  };
}

function ProductDetailRouteWrapper({
  products,
  allProducts,
  onAddToCart,
  onOpenCheckout,
}: {
  products: Product[];
  allProducts: Product[];
  onAddToCart: (product: Product) => void;
  onOpenCheckout: (product: Product, paymentMethod?: string) => void;
}) {
  const { id } = useParams<{ id: string }>();
  const product = products.find((p) => p.id === id) || allProducts.find((p) => p.id === id) || null;

  return (
    <ProductDetailScreen
      product={product}
      allProducts={products}
      onAddToCart={onAddToCart}
      onOpenCheckout={onOpenCheckout}
    />
  );
}

export default function App() {
  const navigate = useNavigate();
  const { settings } = useStoreSettings();
  useEffect(() => {
    preloadReceiptLogo();
  }, []);
  const location = useLocation();
  const currentView: ViewMode = location.pathname.startsWith('/admin') ? 'admin' :
                      location.pathname.startsWith('/product/') ? 'product-detail' :
                      location.pathname === '/products' ? 'products' : 'home';

  // Remember referral codes from shared links (e.g. /?ref=ABC1234) for checkout and registration.
  useEffect(() => {
    const code = new URLSearchParams(location.search).get('ref');
    if (code) rememberReferralCode(code);
  }, [location.search]);

  // Handle legacy hash routing (e.g. /#admin)
  useEffect(() => {
    if (window.location.hash === '#admin') {
      window.location.hash = '';
      navigate('/admin', { replace: true });
    }
  }, [navigate]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [supabaseConnected, setSupabaseConnected] = useState<boolean>(false);
  const [supabaseStatusMsg, setSupabaseStatusMsg] = useState<string>('Connecting to system database...');
  const [isPushing, setIsPushing] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimeoutRef = useRef<number | null>(null);

  const notify = (message: string) => {
    setToastMessage(message);
    if (toastTimeoutRef.current) {
      window.clearTimeout(toastTimeoutRef.current);
    }
    toastTimeoutRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimeoutRef.current = null;
    }, 5000);
  };

  // Admin Auth State
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);
  const [adminRole, setAdminRole] = useState<AdminRole | null>(null);

  useEffect(() => {
    let active = true;

    const restoreAdminSession = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) return;

        const { data: profile, error } = await supabase.from('admin_users').select('role').eq('user_id', session.user.id).maybeSingle();
        if (active && !error && profile) {
          setAdminRole(profile.role === 'owner' ? 'owner' : 'staff');
          setIsAdminAuthenticated(true);
        }
        if (error) await supabase.auth.signOut();
      } catch (error) {
        console.error('Admin session restore error:', error);
      }
    };

    void restoreAdminSession();
    return () => { active = false; };
  }, []);

  const handleAdminLogout = () => {
    void supabase.auth.signOut();
    setIsAdminAuthenticated(false);
    setAdminRole(null);
    setOrders([]);
    navigate('/');
  };

  // Cart State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);

  // Checkout Modal State
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [checkoutSingleProduct, setCheckoutSingleProduct] = useState<Product | null>(null);
  const [checkoutDefaultMethod, setCheckoutDefaultMethod] = useState<string>('airtel');
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');

  // Manual Trigger to Push Data to System Database
  const handlePushToSupabase = async () => {
    setIsPushing(true);
    notify('Syncing all products & orders with system database...');
    const res = await pushDataToSupabase(products, orders);
    setIsPushing(false);
    notify(res.message);
  };

  // Storefront computed view: only active products
  const activeProducts = useMemo(
    () => products.filter((p) => p.is_active !== false && Number(p.stockQuantity ?? 0) > 0),
    [products]
  );
  const catalogProducts = useMemo(() => {
    const salesCounts = new Map<string, number>();
    orders.forEach((order) => {
      if (order.productId && order.status !== 'Cancelled') {
        salesCounts.set(order.productId, (salesCounts.get(order.productId) || 0) + 1);
      }
    });
    return activeProducts.map((product) => ({ ...product, salesCount: salesCounts.get(product.id) || 0 }));
  }, [activeProducts, orders]);

  // Initialize Supabase Connection and fetch live data
  useEffect(() => {
    async function initSupabase() {
      const conn = await checkSupabaseConnection();
      setSupabaseConnected(conn.success);
      setSupabaseStatusMsg(conn.message);

      // Fetch all products (including inactive for admin view)
      try {
        const { data: dbProducts, error: prodErr } = await supabase
          .from('products')
          .select('*')
          .order('created_at', { ascending: false });
        if (!prodErr && dbProducts && dbProducts.length > 0) {
          const normalizedProducts = (dbProducts as Product[]).map(normalizeProduct);
          setProducts(normalizedProducts);
          const firstActive = normalizedProducts.find((p) => p.is_active !== false);
          if (firstActive) setSelectedProduct(firstActive);
        } else if (prodErr) {
          console.error('Products fetch error:', prodErr.message);
          notify(`⚠️ ${friendlyError(prodErr)}`);
          setProducts([]);
        } else {
          setProducts([]);
          setSelectedProduct(null);
        }
      } catch (err: any) {
        console.error('Supabase init error:', err);
        notify(`⚠️ ${friendlyError(err)}`);
      }
    }

    initSupabase();
  }, []);

  // Orders contain customers' personal details, so only admins can read them (enforced by RLS).
  // Load them once an admin session is active.
  useEffect(() => {
    if (!isAdminAuthenticated) return;
    let active = true;
    void (async () => {
      const { data: dbOrders, error: orderErr } = await supabase
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false });
      if (!active) return;
      if (orderErr) {
        console.error('Orders fetch error:', orderErr.message);
        notify(`⚠️ ${friendlyError(orderErr)}`);
        return;
      }
      setOrders((dbOrders || []).map((order) => ({ ...order, source: order.source || 'online' })) as Order[]);
    })();
    return () => { active = false; };
  }, [isAdminAuthenticated]);

  // Supabase Realtime subscriptions — products & orders update live across tabs/devices
  useEffect(() => {
    const prodChannel = supabase
      .channel('products-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newProd = normalizeProduct(payload.new as Product);
            setProducts((prev) => [newProd, ...prev.filter((p) => p.id !== newProd.id)]);
          } else if (payload.eventType === 'UPDATE') {
            const updated = normalizeProduct(payload.new as Product);
            setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
            setSelectedProduct((prev) =>
              prev && prev.id === updated.id ? updated : prev
            );
          } else if (payload.eventType === 'DELETE') {
            setProducts((prev) => prev.filter((p) => p.id !== (payload.old as Product).id));
          }
        }
      )
      .subscribe();

    const ordersChannel = supabase
      .channel('orders-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newOrd = payload.new as Order;
            setOrders((prev) => [newOrd, ...prev.filter((o) => o.id !== newOrd.id)]);
          } else if (payload.eventType === 'UPDATE') {
            const updatedOrd = payload.new as Order;
            setOrders((prev) => prev.map((o) => (o.id === updatedOrd.id ? updatedOrd : o)));
          } else if (payload.eventType === 'DELETE') {
            setOrders((prev) => prev.filter((o) => o.id !== (payload.old as Order).id));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(prodChannel);
      supabase.removeChannel(ordersChannel);
    };
  }, []);

  // Secret Admin Triggers: Hash (#admin), Keyboard Shortcut (Ctrl+Shift+A)
  useEffect(() => {
    const checkHash = () => {
      const hash = window.location.hash.toLowerCase();
      if (hash === '#admin' || hash === '#admin-portal' || hash === '#portal') {
        navigate('/admin');
      }
    };

    checkHash();
    window.addEventListener('hashchange', checkHash);

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        navigate('/admin');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('hashchange', checkHash);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [navigate]);

  // Handle Search Input with Secret Trigger (/admin or adminlogin)
  const handleSearchChange = (query: string) => {
    const trimmed = query.trim().toLowerCase();
    if (trimmed === '/admin' || trimmed === 'adminlogin' || trimmed === '/adminlogin') {
      setSearchQuery('');
      navigate('/admin');
      return;
    }
    setSearchQuery(query);
  };

  // Navigation handlers
  const handleNavigate = (view: ViewMode) => {
    if (view === 'home') navigate('/');
    else if (view === 'products') navigate('/products');
    else if (view === 'product-detail') navigate(`/product/${selectedProduct?.id}`);
    else if (view === 'admin') navigate('/admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectProduct = (product: Product) => {
    setSelectedProduct(product);
    navigate(`/product/${product.id}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // ============================================================
  // Product CRUD handlers (Section 1 fix)
  // ============================================================

  const handleAddProduct = async (newProd: Product) => {
    // Optimistically add to local state immediately
    setProducts((prev) => {
      if (prev.find((p) => p.id === newProd.id)) return prev;
      return [newProd, ...prev];
    });

    try {
      const { error } = await supabase.from('products').insert([{
        id: newProd.id,
        name: newProd.name,
        brand: newProd.brand,
        price: newProd.price,
        formattedPrice: newProd.formattedPrice,
        ram: newProd.ram || null,
        ssd: newProd.ssd || null,
        cpu: newProd.cpu || null,
        screen: newProd.screen || null,
        condition: newProd.condition || 'New',
        badge: newProd.badge || null,
        specs: newProd.specs || {},
        warrantyText: newProd.warrantyText || null,
        image: newProd.image || null,
        galleryImages: newProd.galleryImages || [],
        description: newProd.description || null,
        stockStatus: newProd.stockStatus || 'In Stock',
        stockQuantity: newProd.stockQuantity ?? 0,
        stock_quantity: newProd.stockQuantity ?? 0,
        rating: newProd.rating ?? null,
        reviewsCount: newProd.reviewsCount ?? null,
        category: newProd.category || 'Uncategorized',
        is_active: true,
        is_featured: newProd.is_featured || false,
      }]);

      if (error) {
        notify(`⚠️ ${friendlyError(error)}`);
        console.error('Supabase product insert error:', error);
        setProducts((prev) => prev.filter((p) => p.id !== newProd.id));
      }
    } catch (e: any) {
      notify(`⚠️ ${friendlyError(e)}`);
      console.error('Supabase product insert exception:', e);
      setProducts((prev) => prev.filter((p) => p.id !== newProd.id));
    }
  };

  const handleUpdateProduct = async (updated: Product) => {
    // Optimistic update
    setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    if (selectedProduct?.id === updated.id) setSelectedProduct(updated);

    try {
      const { error } = await supabase
        .from('products')
        .update({
          name: updated.name,
          brand: updated.brand,
          price: updated.price,
          formattedPrice: updated.formattedPrice,
          ram: updated.ram,
          ssd: updated.ssd,
          cpu: updated.cpu || null,
          screen: updated.screen || null,
          condition: updated.condition,
          badge: updated.badge || null,
          specs: updated.specs || {},
          warrantyText: updated.warrantyText || null,
          image: updated.image || null,
          galleryImages: updated.galleryImages || [],
          description: updated.description || null,
          stockStatus: updated.stockStatus || 'In Stock',
          stockQuantity: updated.stockQuantity ?? 0,
          stock_quantity: updated.stockQuantity ?? 0,
          category: updated.category || 'Uncategorized',
          is_active: updated.is_active !== false,
          is_featured: updated.is_featured || false,
        })
        .eq('id', updated.id);

      if (error) {
        notify(`⚠️ ${friendlyError(error)}`);
        const { data } = await supabase.from('products').select('*').eq('id', updated.id).single();
        if (data) setProducts((prev) => prev.map((p) => (p.id === updated.id ? (data as Product) : p)));
      }
    } catch (e: any) {
      notify(`⚠️ ${friendlyError(e)}`);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;

    setProducts((prev) => prev.filter((p) => p.id !== productId));
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
    notify(`"${product.name}" deleted permanently.`);

    try {
      const { error } = await supabase.from('products').delete().eq('id', productId);
      if (error) throw error;
    } catch (e: any) {
      notify(`⚠️ ${friendlyError(e)}`);
    }
  };

  const handleRestoreProduct = async (productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;

    setProducts((prev) => prev.map((p) => (p.id === productId ? { ...p, is_active: true } : p)));
    notify(`"${product.name}" has been restored to the storefront.`);
    try {
      await supabase.from('products').update({ is_active: true }).eq('id', productId);
    } catch (e: any) {
      notify(`⚠️ ${friendlyError(e)}`);
    }
  };

  // ============================================================
  // Order handlers
  // ============================================================

  const handleOrderSuccess = async (orderData: {
    orderId: string;
    customerName: string;
    product: string;
    productId?: string;
    total: number;
    phoneNumber: string;
    district: string;
    paymentMethod: 'airtel' | 'mpamba' | 'bank' | string;
    paymentProofUrl?: string;
    referralCode?: string;
  }) => {
    const newOrder: Order = {
      id: orderData.orderId,
      customerName: orderData.customerName,
      product: orderData.product,
      productId: orderData.productId,
      total: orderData.total,
      formattedTotal: `MWK ${orderData.total.toLocaleString()}`,
      status: 'Pending Verification',
      date: new Date().toISOString().split('T')[0],
      phoneNumber: orderData.phoneNumber,
      district: orderData.district,
      paymentMethod: orderData.paymentMethod,
      paymentProofUrl: orderData.paymentProofUrl,
      source: 'online',
    };

    setOrders((prev) => [newOrder, ...prev]);

    // Save to Supabase
    try {
      const { error: orderInsertError } = await supabase.from('orders').insert([{
        id: newOrder.id,
        customerName: newOrder.customerName,
        product: newOrder.product,
        productId: newOrder.productId || null,
        total: newOrder.total,
        formattedTotal: newOrder.formattedTotal,
        status: newOrder.status,
        date: newOrder.date,
        phoneNumber: newOrder.phoneNumber || null,
        district: newOrder.district || null,
        paymentMethod: newOrder.paymentMethod || null,
        paymentProofUrl: newOrder.paymentProofUrl || null,
        source: newOrder.source || 'online',
        original_catalog_price: newOrder.originalCatalogPrice || null,
        // The database checks the code and decides who gets referral credit.
        referral_code: orderData.referralCode || null,
      }]);
      if (orderInsertError) {
        console.error('Customer order save failed:', orderInsertError);
        notify(`⚠️ Order could not be saved: ${friendlyError(orderInsertError)}`);
      }
    } catch (e) {
      console.warn('Supabase order insert skipped:', e);
    }

    if (!checkoutSingleProduct) {
      setCart([]);
    }
  };

  const handleReviewOrder = async (orderId: string, action: 'approve' | 'reject') => {
    const order = orders.find((item) => item.id === orderId);
    if (!order) return;

    const nextStatus: Order['status'] = action === 'approve' ? 'Paid' : 'Rejected';
    const previousStatus = order.status;

    setOrders((previous) => previous.map((item) => (item.id === orderId ? { ...item, status: nextStatus } : item)));

    try {
      const { error } = await supabase.from('orders').update({ status: nextStatus }).eq('id', orderId);
      if (error) throw error;

      if (action === 'approve' && order.productId) {
        const stockUpdated = await decrementProductStock(order.productId, 1);
        if (!stockUpdated) {
          await supabase.from('orders').update({ status: previousStatus }).eq('id', orderId);
          setOrders((previous) => previous.map((item) => (item.id === orderId ? { ...item, status: previousStatus } : item)));
          notify(`Approval could not be completed because stock is no longer available for ${order.product}.`);
          return;
        }
      }

      notify(action === 'approve' ? `Order ${orderId} approved. Receipt is now available.` : `Order ${orderId} rejected.`);
    } catch (error: any) {
      setOrders((previous) => previous.map((item) => (item.id === orderId ? { ...item, status: previousStatus } : item)));
      notify(`⚠️ ${friendlyError(error)}`);
    }
  };

  const handleRecordInStoreSale = async (order: Order) => {
    setOrders((previous) => [order, ...previous.filter((item) => item.id !== order.id)]);
    const { error } = await supabase.from('orders').insert([{
      id: order.id,
      customerName: order.customerName,
      product: order.product,
      productId: order.productId || null,
      total: order.total,
      formattedTotal: order.formattedTotal,
      status: order.status,
      date: order.date,
      paymentMethod: order.paymentMethod,
      source: order.source,
      original_catalog_price: order.originalCatalogPrice ?? null,
    }]);
    if (error) throw new Error(error.message);
  };

  // Bug #6/#20 fix: handleCancelOrder — marks Cancelled, restores stock
  const handleCancelOrder = async (orderId: string) => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;

    // Optimistic update
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: 'Cancelled' as const } : o))
    );

    try {
      await supabase.from('orders').update({ status: 'Cancelled' }).eq('id', orderId);

      // Restore stock if we know the productId
      if (order.productId) {
        const restored = await restoreProductStock(order.productId, 1);
        if (restored) {
          notify(`Order ${orderId} cancelled. Stock restored for ${order.product}.`);
        } else {
          notify(`Order ${orderId} cancelled (stock restore skipped — product not found).`);
        }
      } else {
        notify(`Order ${orderId} cancelled.`);
      }
    } catch (e: any) {
      notify(`⚠️ ${friendlyError(e)}`);
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: order.status } : o))
      );
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    const previousOrders = orders;
    setOrders((current) => current.filter((order) => order.id !== orderId));
    const { error } = await supabase.from('orders').delete().eq('id', orderId);
    if (error) {
      setOrders(previousOrders);
      notify(`⚠️ ${friendlyError(error)}`);
      return;
    }
    notify(`Order ${orderId} permanently deleted.`);
  };

  // Cart logic
  const handleAddToCart = (product: Product) => {
    // Block adding out-of-stock products
    const stockQty = Number(product.stockQuantity ?? 0);
    if (stockQty <= 0 && product.stockStatus !== 'Pre-order') {
      notify(`"${product.name}" is currently out of stock.`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.product.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
    setIsCartOpen(true);
  };

  const handleUpdateQuantity = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id === productId) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const handleRemoveItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product.id !== productId));
  };

  const handleClearCart = () => {
    setCart([]);
  };

  // Guard: sync cart against deleted/inactive products
  // When products list updates (e.g. after delete), flag unavailable cart items
  const activeProductIds = new Set(products.map((p) => p.id));
  const sanitizedCart: CartItem[] = cart.map((item) => ({
    ...item,
    product: {
      ...item.product,
      // Mark as inactive if product was deleted from the storefront
      is_active: activeProductIds.has(item.product.id)
        ? (item.product.is_active !== false)
        : false,
    },
  }));

  // Checkout Trigger
  const handleOpenCheckout = (product?: Product | null, paymentMethod?: string) => {
    setCheckoutSingleProduct(product || null);
    setCheckoutDefaultMethod(paymentMethod || settings.paymentMethods.find((method) => method.enabled)?.id || '');
    setIsCartOpen(false);
    setIsCheckoutOpen(true);
  };

  const handleOpenReceiptGenerator = (order?: Order | null) => {
    setReceiptOrder(order || null);
    setIsCartOpen(false);
    setIsReceiptOpen(true);
  };

  const cartCount = sanitizedCart.reduce((acc, i) => acc + i.quantity, 0);
  const cartTotalMWK = sanitizedCart
    .filter((i) => i.product.is_active !== false)
    .reduce((acc, i) => acc + i.product.price * i.quantity, 0);

  return (
    <div className="min-h-screen flex flex-col bg-background text-on-background overflow-x-hidden">
      {!(currentView === 'admin' && !isAdminAuthenticated) && (
        <Navbar
          cartCount={cartCount}
          onOpenCart={() => setIsCartOpen(true)}
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          isAdminAuthenticated={isAdminAuthenticated}
        />
      )}

      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm rounded-2xl bg-surface-container-high border border-outline-variant/80 px-4 py-3 shadow-2xl text-sm text-on-surface">
          {toastMessage}
        </div>
      )}

      {/* Main Screen Router */}
      <div className="flex-1 pb-16 lg:pb-0 w-full">
        <Routes>
          <Route path="/" element={
            <HomeScreen
              onSelectProduct={handleSelectProduct}
              onAddToCart={handleAddToCart}
              featuredProducts={catalogProducts.filter((product) => product.is_featured).length > 0
                ? catalogProducts.filter((product) => product.is_featured)
                : catalogProducts}
              products={catalogProducts}
              onNotify={notify}
            />
          } />

          <Route path="/products" element={
            <ProductsScreen
              products={catalogProducts}
              onSelectProduct={handleSelectProduct}
              onAddToCart={handleAddToCart}
              searchQuery={searchQuery}
            />
          } />
          {/* Old catalog URL from the previous store */}
          <Route path="/laptops" element={<Navigate to="/products" replace />} />

          <Route path="/product/:id" element={
            <ProductDetailRouteWrapper
              products={activeProducts}
              allProducts={products}
              onAddToCart={handleAddToCart}
              onOpenCheckout={(prod, method) => handleOpenCheckout(prod, method)}
            />
          } />

          <Route path="/business" element={<BusinessScreen />} />
          <Route path="/success-stories" element={<SuccessStoriesScreen />} />
          <Route path="/wellness" element={<WellnessScreen />} />
          <Route path="/wellness/:slug" element={<WellnessTopicScreen />} />
          <Route path="/diseases" element={<Navigate to="/wellness" replace />} />
          <Route path="/testimonies" element={<TestimoniesScreen products={activeProducts} />} />
          <Route path="/faqs" element={<FaqsScreen />} />
          <Route path="/register" element={<RegisterScreen />} />
          <Route path="/login" element={<MemberLoginScreen />} />
          <Route path="/account" element={<AccountScreen />} />
          <Route path="/reset-password" element={<ResetPasswordScreen />} />

          <Route path="/admin" element={
            !isAdminAuthenticated ? (
              <AdminLoginScreen
                onLoginSuccess={async () => {
                  const { data: { user } } = await supabase.auth.getUser();
                  const { data: profile } = user ? await supabase.from('admin_users').select('role').eq('user_id', user.id).maybeSingle() : { data: null };
                  setAdminRole(profile?.role === 'owner' ? 'owner' : 'staff');
                  setIsAdminAuthenticated(Boolean(profile));
                }}
              />
            ) : (
              <AdminScreen
                orders={orders}
                products={products}
                onAddProduct={handleAddProduct}
                onUpdateProduct={handleUpdateProduct}
                onDeleteProduct={handleDeleteProduct}
                onRestoreProduct={handleRestoreProduct}
                onCancelOrder={handleCancelOrder}
                onDeleteOrder={handleDeleteOrder}
                onNavigate={handleNavigate}
                onLogout={handleAdminLogout}
                onNotify={notify}
                onGenerateReceipt={handleOpenReceiptGenerator}
                onReviewOrder={handleReviewOrder}
                onRecordInStoreSale={handleRecordInStoreSale}
                adminRole={adminRole || 'staff'}
                settings={settings}
              />
            )
          } />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>

      {/* Footer (Hide on Admin page for full screen dashboard layout) */}
      {currentView !== 'admin' && <Footer />}

      {/* Cart Drawer */}
      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        cartItems={sanitizedCart}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onClearCart={handleClearCart}
        onCheckout={() => handleOpenCheckout(null)}
        onAddMoreProducts={() => navigate('/products')}
      />

      {/* Payment / Checkout Modal */}
      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        onBackToCart={() => {
          setIsCheckoutOpen(false);
          if (!checkoutSingleProduct) setIsCartOpen(true); // only reopen cart if it was a cart checkout
        }}
        singleProduct={checkoutSingleProduct}
        cartItems={sanitizedCart}
        cartTotalMWK={cartTotalMWK}
        onOrderSuccess={handleOrderSuccess}
        defaultMethod={checkoutDefaultMethod}
        settings={settings}
      />

      {isReceiptOpen && (
        <ReceiptGenerator
          order={receiptOrder}
          cartTotalMWK={cartTotalMWK}
          onClose={() => setIsReceiptOpen(false)}
          onNotify={notify}
          settings={settings}
        />
      )}

    </div>
  );
}
