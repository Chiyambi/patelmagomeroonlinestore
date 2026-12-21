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
import { supabase, checkSupabaseConnection, reviewOrder, cancelOrder, deleteOrder, setStockLevel, logAdminEvent } from './lib/supabase';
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

        // The database decides: admin account AND multi-factor sign-in complete.
        const { data: status, error } = await supabase.rpc('admin_status');
        if (active && !error && status?.has_access) {
          setAdminRole(status.role === 'owner' ? 'owner' : 'staff');
          setIsAdminAuthenticated(true);
        }
      } catch (error) {
        console.error('Admin session restore error:', error);
      }
    };

    void restoreAdminSession();
    return () => { active = false; };
  }, []);

  // Admin sessions end after 30 minutes without activity, and immediately if
  // the session is signed out elsewhere (e.g. the account was removed).
  useEffect(() => {
    if (!isAdminAuthenticated) return;
    const IDLE_MS = 30 * 60 * 1000;
    let timer = window.setTimeout(() => handleAdminLogout(), IDLE_MS);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => handleAdminLogout(), IDLE_MS);
    };
    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'] as const;
    events.forEach((name) => window.addEventListener(name, reset, { passive: true }));
    const { data: subscription } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setIsAdminAuthenticated(false);
        setAdminRole(null);
        setOrders([]);
      }
    });
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, reset));
      subscription.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdminAuthenticated]);

  const handleAdminLogout = () => {
    void logAdminEvent('admin_sign_out').finally(() => supabase.auth.signOut());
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
    const previous = products.find((p) => p.id === updated.id);
    // Optimistic update
    setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    if (selectedProduct?.id === updated.id) setSelectedProduct(updated);

    try {
      // Stock only changes through the database's stock function, which refuses
      // the change if an order or another admin changed stock in the meantime.
      const newStock = Number(updated.stockQuantity ?? 0);
      const oldStock = Number(previous?.stockQuantity ?? 0);
      if (previous && newStock !== oldStock) {
        await setStockLevel(updated.id, newStock, oldStock);
      }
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

  // The order itself is created by the database (place_order) inside the checkout.
  const handleOrderSuccess = () => {
    if (!checkoutSingleProduct) {
      setCart([]);
    }
  };

  const refreshOrder = (row: Record<string, unknown> | null | undefined) => {
    if (!row || typeof row.id !== 'string') return;
    const next = { ...(row as unknown as Order), source: (row.source as string) || 'online' };
    setOrders((previous) => previous.map((item) => (item.id === next.id ? { ...item, ...next } : item)));
  };

  const handleReviewOrder = async (orderId: string, action: 'approve' | 'reject') => {
    try {
      // Status and stock change together in one database transaction.
      const row = await reviewOrder(orderId, action);
      refreshOrder(row);
      notify(action === 'approve' ? `Order ${orderId} approved. Receipt is now available.` : `Order ${orderId} rejected.`);
    } catch (error) {
      notify(`⚠️ ${friendlyError(error)}`);
    }
  };

  const handleRecordInStoreSale = (order: Order) => {
    setOrders((previous) => [order, ...previous.filter((item) => item.id !== order.id)]);
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      // Returns stock automatically if the order had been paid.
      const row = await cancelOrder(orderId);
      refreshOrder(row);
      notify(`Order ${orderId} cancelled.`);
    } catch (e) {
      notify(`⚠️ ${friendlyError(e)}`);
    }
  };

  const handleDeleteOrder = async (orderId: string) => {
    await deleteOrder(orderId);
    setOrders((current) => current.filter((order) => order.id !== orderId));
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
                onLoginSuccess={(role) => {
                  setAdminRole(role);
                  setIsAdminAuthenticated(true);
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
