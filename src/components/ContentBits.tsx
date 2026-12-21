import React from 'react';
import { Link } from 'react-router-dom';

/** Page title block shared by the content pages. */
export const PageHeader: React.FC<{
  eyebrow?: string;
  title: string;
  description?: string;
  crumbs?: Array<{ label: string; to?: string }>;
}> = ({ eyebrow, title, description, crumbs = [] }) => (
  <header className="mb-8">
    <nav className="flex items-center gap-2 text-on-surface-variant text-sm font-bold mb-5 flex-wrap" aria-label="Breadcrumb">
      <Link to="/" className="hover:text-primary transition-colors">Home</Link>
      {crumbs.map((crumb) => (
        <React.Fragment key={crumb.label}>
          <span className="material-symbols-outlined text-[16px]">chevron_right</span>
          {crumb.to ? (
            <Link to={crumb.to} className="hover:text-primary transition-colors">{crumb.label}</Link>
          ) : (
            <span className="text-primary">{crumb.label}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
    {eyebrow && <p className="text-xs font-black uppercase tracking-[0.2em] text-primary mb-2">{eyebrow}</p>}
    <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-on-background">{title}</h1>
    {description && <p className="mt-3 max-w-2xl text-on-surface-variant text-base sm:text-lg leading-relaxed">{description}</p>}
  </header>
);

/**
 * Renders admin-written plain text safely: blank lines split paragraphs,
 * lines starting with "- " become bullet lists. No HTML is interpreted.
 */
export const PlainText: React.FC<{ text: string; className?: string }> = ({ text, className = '' }) => {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  return (
    <div className={`space-y-4 leading-relaxed ${className}`}>
      {blocks.map((block, index) => {
        const lines = block.split('\n');
        if (lines.every((line) => /^\s*[-•*]\s+/.test(line))) {
          return (
            <ul key={index} className="list-disc pl-6 space-y-1">
              {lines.map((line, lineIndex) => <li key={lineIndex}>{line.replace(/^\s*[-•*]\s+/, '')}</li>)}
            </ul>
          );
        }
        return (
          <p key={index}>
            {lines.map((line, lineIndex) => (
              <React.Fragment key={lineIndex}>
                {lineIndex > 0 && <br />}
                {line}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
};

export const EmptyState: React.FC<{ icon: string; title: string; children?: React.ReactNode }> = ({ icon, title, children }) => (
  <div className="bg-surface-container-lowest p-10 text-center rounded-2xl border border-outline-variant/40">
    <span className="material-symbols-outlined text-5xl text-outline mb-2">{icon}</span>
    <h2 className="text-lg font-bold text-on-surface mb-1">{title}</h2>
    {children && <div className="text-on-surface-variant">{children}</div>}
  </div>
);

export const LoadingBlock: React.FC = () => (
  <div className="py-16 flex justify-center" role="status" aria-label="Loading">
    <span className="w-8 h-8 border-[3px] border-primary border-t-transparent rounded-full animate-spin" />
  </div>
);

export const Stars: React.FC<{ rating: number; className?: string }> = ({ rating, className = '' }) => (
  <span className={`inline-flex text-amber-500 ${className}`} aria-label={`${rating} out of 5 stars`}>
    {Array.from({ length: 5 }, (_, index) => (
      <span key={index} className="material-symbols-outlined text-[18px]" data-weight={index < rating ? 'fill' : '0'} aria-hidden="true">
        star
      </span>
    ))}
  </span>
);
