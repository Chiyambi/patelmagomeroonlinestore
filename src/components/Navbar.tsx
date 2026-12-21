import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Logo } from './Logo';
import { useMember } from '../lib/members';

interface NavbarProps {
  cartCount: number;
  onOpenCart: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  isAdminAuthenticated?: boolean;
}

interface MenuItem {
  label: string;
  to: string;
  children?: Array<{ label: string; to: string; description: string }>;
}

export const MAIN_MENU: MenuItem[] = [
  {
    label: 'Business',
    to: '/business',
    children: [
      { label: 'About Us', to: '/business', description: 'Who we are and how to reach us' },
      { label: 'Success Stories', to: '/success-stories', description: 'Stories from our business' },
    ],
  },
  { label: 'Products', to: '/products' },
  {
    label: 'Health & Wellness',
    to: '/wellness',
    children: [
      { label: 'Wellness Topics', to: '/wellness', description: 'Everyday health guidance' },
      { label: 'Testimonies', to: '/testimonies', description: 'What our customers say' },
    ],
  },
  { label: 'FAQs', to: '/faqs' },
];

function isSectionActive(item: MenuItem, pathname: string): boolean {
  const paths = [item.to, ...(item.children?.map((child) => child.to) || [])];
  if (item.to === '/products' && pathname.startsWith('/product/')) return true;
  return paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

const DesktopDropdown: React.FC<{ item: MenuItem; active: boolean }> = ({ item, active }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="true"
        className={`flex items-center gap-0.5 py-1 text-sm font-semibold transition-colors ${
          active ? 'text-primary' : 'text-on-surface-variant hover:text-primary'
        }`}
      >
        {item.label}
        <span className={`material-symbols-outlined text-[18px] transition-transform ${open ? 'rotate-180' : ''}`}>expand_more</span>
      </button>
      {open && (
        <div className="absolute left-1/2 -translate-x-1/2 top-full pt-2 z-50">
          <div className="w-64 bg-surface-container-lowest border border-outline-variant/50 rounded-2xl shadow-xl p-2">
            {item.children!.map((child) => (
              <Link
                key={child.to + child.label}
                to={child.to}
                className="block rounded-xl px-3 py-2.5 hover:bg-primary-fixed/50"
              >
                <span className="block text-sm font-bold text-on-surface">{child.label}</span>
                <span className="block text-xs text-on-surface-variant">{child.description}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const Navbar: React.FC<NavbarProps> = ({
  cartCount,
  onOpenCart,
  searchQuery,
  onSearchChange,
  isAdminAuthenticated = false,
}) => {
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = location.pathname;
  const isAdmin = pathname.startsWith('/admin');
  const { member } = useMember();

  useEffect(() => setMobileMenuOpen(false), [pathname]);

  const handleSearch = (value: string) => {
    onSearchChange(value);
    if (pathname !== '/products' && !value.trim().startsWith('/')) navigate('/products');
  };

  const searchInput = (autoFocus = false) => (
    <div className="relative w-full">
      <input
        className="w-full pl-11 pr-4 py-2.5 bg-surface-container-low rounded-full border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-primary transition-all placeholder:text-on-surface-variant/60"
        placeholder="Search products…"
        type="search"
        aria-label="Search products"
        autoFocus={autoFocus}
        value={searchQuery}
        onChange={(e) => handleSearch(e.target.value)}
      />
      <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-outline">search</span>
    </div>
  );

  const bottomLink = (to: string, icon: string, label: string, active: boolean) => (
    <Link to={to} className={`flex flex-col items-center gap-0.5 px-3 py-1 ${active ? 'text-primary' : 'text-on-surface-variant'}`}>
      <span className="material-symbols-outlined" data-weight={active ? 'fill' : '0'}>{icon}</span>
      <span className="text-[10px] font-bold">{label}</span>
    </Link>
  );

  return (
    <>
      <header className="sticky top-0 w-full z-50 bg-surface/95 backdrop-blur-md border-b border-outline-variant/30 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-3 flex justify-between items-center gap-3 md:gap-6">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((value) => !value)}
              className="lg:hidden p-2 -ml-2 rounded-full hover:bg-surface-container-low text-on-surface min-w-[44px] min-h-[44px] flex items-center justify-center"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
            >
              <span className="material-symbols-outlined">{mobileMenuOpen ? 'close' : 'menu'}</span>
            </button>
            <Link to="/" className="shrink-0 flex items-center hover:opacity-95 min-w-0" aria-label="Home">
              <Logo size="md" />
            </Link>
          </div>

          <nav className="hidden lg:flex items-center gap-6 xl:gap-8 shrink-0" aria-label="Main">
            {MAIN_MENU.map((item) => {
              const active = isSectionActive(item, pathname);
              return item.children ? (
                <DesktopDropdown key={item.label} item={item} active={active} />
              ) : (
                <NavLink
                  key={item.label}
                  to={item.to}
                  className={`py-1 text-sm font-semibold transition-colors ${active ? 'text-primary' : 'text-on-surface-variant hover:text-primary'}`}
                >
                  {item.label}
                </NavLink>
              );
            })}
          </nav>

          <div className="hidden md:flex flex-1 max-w-xs xl:max-w-sm">{searchInput()}</div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileSearchOpen(!mobileSearchOpen)}
              className="md:hidden p-2.5 rounded-full hover:bg-surface-container-low text-on-surface flex items-center justify-center min-w-[44px] min-h-[44px]"
              aria-label="Search"
            >
              <span className="material-symbols-outlined text-[22px]">search</span>
            </button>

            {!isAdmin && (
              <button
                type="button"
                onClick={onOpenCart}
                className="p-2.5 rounded-full hover:bg-surface-container-low text-primary relative flex items-center justify-center min-w-[44px] min-h-[44px]"
                aria-label={`Shopping cart, ${cartCount} item${cartCount === 1 ? '' : 's'}`}
              >
                <span className="material-symbols-outlined text-[24px]">shopping_cart</span>
                {cartCount > 0 && (
                  <span className="absolute top-1 right-1 bg-primary text-on-primary text-[10px] font-black min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full shadow-md">
                    {cartCount}
                  </span>
                )}
              </button>
            )}

            {!isAdmin && (
              member ? (
                <Link
                  to="/account"
                  className="flex p-2.5 rounded-full hover:bg-surface-container-low text-primary items-center justify-center min-w-[44px] min-h-[44px]"
                  aria-label="My account"
                  title="My account"
                >
                  <span className="material-symbols-outlined text-[24px]" data-weight={pathname === '/account' ? 'fill' : '0'}>account_circle</span>
                </Link>
              ) : (
                <Link
                  to="/register"
                  className="hidden sm:inline-flex items-center gap-1 bg-primary text-on-primary px-4 py-2 rounded-full text-sm font-bold hover:brightness-110"
                >
                  Join
                </Link>
              )
            )}

            {isAdminAuthenticated && (
              <Link
                to="/admin"
                className="hidden sm:flex p-2.5 rounded-full hover:bg-surface-container-low text-primary items-center justify-center min-w-[44px] min-h-[44px]"
                title="Admin Dashboard"
              >
                <span className="material-symbols-outlined text-[24px]">admin_panel_settings</span>
              </Link>
            )}
          </div>
        </div>

        {mobileSearchOpen && <div className="md:hidden px-4 pb-3">{searchInput(true)}</div>}

        {mobileMenuOpen && (
          <nav className="lg:hidden border-t border-outline-variant/30 bg-surface max-h-[calc(100vh-72px)] overflow-y-auto" aria-label="Main">
            <ul className="max-w-7xl mx-auto px-4 py-3 space-y-1">
              <li>
                <Link to="/" className={`block rounded-xl px-3 py-3 font-bold ${pathname === '/' ? 'bg-primary-fixed/60 text-primary' : 'text-on-surface'}`}>Home</Link>
              </li>
              {MAIN_MENU.map((item) => (
                <li key={item.label}>
                  {item.children ? (
                    <>
                      <p className="px-3 pt-3 pb-1 text-xs font-black uppercase tracking-wider text-on-surface-variant">{item.label}</p>
                      <ul>
                        {item.children.map((child) => (
                          <li key={child.to + child.label}>
                            <Link
                              to={child.to}
                              className={`block rounded-xl px-3 py-3 font-bold ${pathname === child.to ? 'bg-primary-fixed/60 text-primary' : 'text-on-surface'}`}
                            >
                              {child.label}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <Link
                      to={item.to}
                      className={`block rounded-xl px-3 py-3 font-bold ${isSectionActive(item, pathname) ? 'bg-primary-fixed/60 text-primary' : 'text-on-surface'}`}
                    >
                      {item.label}
                    </Link>
                  )}
                </li>
              ))}
              <li className="pt-2 mt-2 border-t border-outline-variant/30">
                {member ? (
                  <Link to="/account" className="block rounded-xl px-3 py-3 font-bold text-primary">My account &amp; referral link</Link>
                ) : (
                  <div className="grid grid-cols-2 gap-2 px-1">
                    <Link to="/register" className="text-center rounded-xl px-3 py-3 font-bold bg-primary text-on-primary">Join</Link>
                    <Link to="/login" className="text-center rounded-xl px-3 py-3 font-bold border border-outline-variant text-on-surface">Sign in</Link>
                  </div>
                )}
              </li>
              {isAdminAuthenticated && (
                <li>
                  <Link to="/admin" className="block rounded-xl px-3 py-3 font-bold text-primary">Admin Dashboard</Link>
                </li>
              )}
            </ul>
          </nav>
        )}
      </header>

      <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-surface/95 backdrop-blur-md border-t border-outline-variant flex justify-around items-center py-2 z-40 shadow-lg" aria-label="Quick links">
        {bottomLink('/', 'home', 'Home', pathname === '/')}
        {bottomLink('/products', 'storefront', 'Shop', pathname === '/products' || pathname.startsWith('/product/'))}
        {bottomLink('/wellness', 'spa', 'Wellness', pathname.startsWith('/wellness') || pathname === '/testimonies')}
        {!isAdmin && (
          <button type="button" onClick={onOpenCart} className="flex flex-col items-center gap-0.5 px-3 py-1 text-on-surface-variant relative" aria-label="Cart">
            <span className="material-symbols-outlined">shopping_cart</span>
            <span className="text-[10px] font-bold">Cart</span>
            {cartCount > 0 && (
              <span className="absolute top-0 right-2 bg-primary text-on-primary text-[8px] font-bold w-4 h-4 flex items-center justify-center rounded-full">
                {cartCount}
              </span>
            )}
          </button>
        )}
        {bottomLink('/faqs', 'help', 'FAQs', pathname === '/faqs')}
      </nav>
    </>
  );
};
