import React from 'react';
import { useStoreSettings } from '../lib/storeSettings';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  /** Hide the wordmark and show only the leaf mark. */
  iconOnly?: boolean;
}

export const STORE_LOGO_URL = '/patel-logo.svg';

export const Logo: React.FC<LogoProps> = ({ size = 'md', className = '', iconOnly = false }) => {
  const { settings } = useStoreSettings();
  const iconClasses = {
    sm: 'h-8 w-8',
    md: 'h-10 w-10 sm:h-11 sm:w-11',
    lg: 'h-14 w-14 sm:h-16 sm:w-16',
  };
  const textClasses = {
    sm: 'text-sm',
    md: 'text-base sm:text-lg',
    lg: 'text-xl sm:text-2xl',
  };
  const logoSrc = settings.logoUrl || STORE_LOGO_URL;

  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <img
        src={logoSrc}
        alt=""
        className={`${iconClasses[size]} object-contain rounded-xl shadow-sm`}
        onError={(event) => {
          if (!event.currentTarget.src.endsWith(STORE_LOGO_URL)) event.currentTarget.src = STORE_LOGO_URL;
        }}
      />
      {!iconOnly && (
        <span className={`${textClasses[size]} font-black tracking-tight text-primary leading-none whitespace-nowrap`}>
          {settings.businessName}
        </span>
      )}
    </div>
  );
};
