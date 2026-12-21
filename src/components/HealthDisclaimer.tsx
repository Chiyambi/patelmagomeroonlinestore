import React from 'react';

interface HealthDisclaimerProps {
  variant?: 'banner' | 'compact';
  className?: string;
}

export const HEALTH_DISCLAIMER_TEXT =
  'Our products are natural wellness products and food supplements, not medicines. They are not meant to diagnose, treat, cure or prevent any disease. If you are ill, pregnant, breastfeeding or taking medicine, speak to a doctor or pharmacist first, and never stop prescribed treatment without medical advice.';

export const HealthDisclaimer: React.FC<HealthDisclaimerProps> = ({ variant = 'banner', className = '' }) => {
  if (variant === 'compact') {
    return (
      <p className={`text-xs leading-relaxed text-on-surface-variant ${className}`}>
        {HEALTH_DISCLAIMER_TEXT}
      </p>
    );
  }

  return (
    <aside
      className={`flex gap-3 rounded-2xl border border-secondary-fixed-dim/60 bg-secondary-container/40 p-4 text-sm text-on-secondary-container ${className}`}
      role="note"
    >
      <span className="material-symbols-outlined shrink-0 text-[22px]">info</span>
      <p className="leading-relaxed">{HEALTH_DISCLAIMER_TEXT}</p>
    </aside>
  );
};
