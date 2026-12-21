import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Logo } from './Logo';
import { useStoreSettings } from '../lib/storeSettings';
import { HealthDisclaimer } from './HealthDisclaimer';

export const Footer: React.FC = () => {
  const navigate = useNavigate();
  const { settings } = useStoreSettings();
  const [clickCount, setClickCount] = React.useState(0);

  // Hidden admin shortcut: triple-click the copyright line.
  const handleCopyrightClick = () => {
    const newCount = clickCount + 1;
    if (newCount >= 3) {
      setClickCount(0);
      navigate('/admin');
    } else {
      setClickCount(newCount);
      setTimeout(() => setClickCount(0), 1500);
    }
  };

  const linkClass = 'text-on-surface-variant hover:text-primary transition-colors text-sm';

  return (
    <footer className="bg-surface-container-highest border-t border-outline-variant mt-12 pb-16 lg:pb-0">
      <div className="w-full py-10 px-4 md:px-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 max-w-7xl mx-auto">
        <div className="flex flex-col gap-3 sm:col-span-2 lg:col-span-1">
          <Link to="/" className="w-fit hover:opacity-90" aria-label="Home">
            <Logo size="md" />
          </Link>
          <p className="text-on-surface-variant text-sm leading-relaxed">{settings.heroDescription}</p>
          <div className="flex items-center gap-3 mt-1">
            {settings.paymentMethods.filter((method) => method.enabled && method.logoUrl).map((method) => (
              <div key={method.id} className="bg-white p-2 rounded-xl shadow-sm flex items-center justify-center border border-outline-variant/30">
                <img src={method.logoUrl} alt={method.label} className="h-5 object-contain" />
              </div>
            ))}
          </div>
        </div>

        <div>
          <h2 className="font-bold text-on-surface mb-3 uppercase tracking-wider text-xs">Shop</h2>
          <ul className="flex flex-col gap-2">
            <li><Link to="/products" className={linkClass}>All Products</Link></li>
            <li><Link to="/wellness" className={linkClass}>Health &amp; Wellness</Link></li>
            <li><Link to="/testimonies" className={linkClass}>Testimonies</Link></li>
            <li><Link to="/faqs" className={linkClass}>FAQs</Link></li>
          </ul>
        </div>

        <div>
          <h2 className="font-bold text-on-surface mb-3 uppercase tracking-wider text-xs">Business</h2>
          <ul className="flex flex-col gap-2">
            <li><Link to="/business" className={linkClass}>About Us</Link></li>
            <li><Link to="/success-stories" className={linkClass}>Success Stories</Link></li>
          </ul>
        </div>

        <div>
          <h2 className="font-bold text-on-surface mb-3 uppercase tracking-wider text-xs">Contact</h2>
          <address className="text-sm text-on-surface-variant not-italic leading-relaxed">
            <strong>{settings.businessName}</strong><br />
            {settings.addressLines.map((line) => <React.Fragment key={line}>{line}<br /></React.Fragment>)}
            {settings.phone && <><a href={`tel:${settings.phone.replace(/\s/g, '')}`} className="hover:text-primary">{settings.phone}</a><br /></>}
            {settings.email && <a href={`mailto:${settings.email}`} className="hover:text-primary break-all">{settings.email}</a>}
          </address>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 md:px-8 pb-6">
        <HealthDisclaimer variant="compact" className="max-w-4xl" />
      </div>

      <div className="max-w-7xl mx-auto px-4 py-4 border-t border-outline-variant/30 text-center">
        <p onClick={handleCopyrightClick} className="text-on-surface-variant text-xs opacity-80 cursor-default select-none">
          © {new Date().getFullYear()} {settings.businessName}. All rights reserved.
        </p>
      </div>
    </footer>
  );
};
