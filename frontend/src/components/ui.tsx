import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Offering } from '../lib/types';
import { Icon } from './Icon';
import { PageDoodles, type DoodleTheme } from './PageDoodles';

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 py-12 text-slate-500">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function SkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="card animate-pulse overflow-hidden">
          <div className="h-40 bg-slate-200" />
          <div className="space-y-2 p-4">
            <div className="h-4 w-2/3 rounded bg-slate-200" />
            <div className="h-3 w-1/2 rounded bg-slate-200" />
            <div className="h-8 w-full rounded bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

type AlertKind = 'error' | 'success' | 'info' | 'warning';
const alertStyles: Record<AlertKind, string> = {
  error: 'border-red-200 bg-red-50 text-red-800',
  success: 'border-teal-200 bg-teal-50 text-teal-900',
  info: 'border-navy-100 bg-navy-50 text-navy-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
};
export function Alert({ kind = 'info', title, children }: { kind?: AlertKind; title?: string; children?: ReactNode }) {
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`rounded-lg border px-4 py-3 text-sm ${alertStyles[kind]}`}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-10 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-2xl text-red-600">!</div>
      <p className="font-semibold text-navy-900">We couldn't load this</p>
      <p className="max-w-md text-sm text-slate-600">{message}</p>
      {onRetry && (
        <button className="btn-primary" onClick={onRetry}>
          <Icon name="refresh" /> Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, message, action }: { title: string; message?: string; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
      <svg viewBox="0 0 64 64" className="h-14 w-14 text-slate-300" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
        <circle cx="28" cy="28" r="16" />
        <path d="M40 40l12 12" strokeLinecap="round" />
      </svg>
      <p className="font-semibold text-navy-900">{title}</p>
      {message && <p className="max-w-md text-sm text-slate-600">{message}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Image with a branded gradient fallback (offline demo / broken URL still looks intentional). */
export function SmartImage({ src, alt, className = '', fallback }: { src: string; alt: string; className?: string; fallback?: ReactNode }) {
  // Remember WHICH src failed, so a new src (e.g. a freshly uploaded photo) is always tried again
  const [failedSrc, setFailedSrc] = useState<string>();
  const failed = failedSrc === src;
  if ((failed || !src) && fallback) return <>{fallback}</>;
  if (failed || !src) {
    return (
      <div className={`relative flex items-end overflow-hidden bg-gradient-to-br from-navy-800 via-navy-600 to-teal-500 ${className}`} role="img" aria-label={alt}>
        <svg viewBox="0 0 400 200" preserveAspectRatio="none" className="absolute inset-0 h-full w-full opacity-40" aria-hidden>
          <circle cx="320" cy="50" r="26" fill="#fde68a" />
          <path d="M0 200 L90 90 L160 160 L240 70 L400 200 Z" fill="#0b1f3a" />
          <path d="M0 200 Q100 150 200 175 T400 165 L400 200 Z" fill="#14b8a6" />
        </svg>
        <span className="relative p-3 text-sm font-semibold text-white drop-shadow">{alt}</span>
      </div>
    );
  }
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailedSrc(src)} className={`bg-gradient-to-br from-navy-700 to-teal-500 object-cover ${className}`} />;
}

export function AvailabilityBadge({ offering }: { offering: Pick<Offering, 'remaining' | 'unitLabel' | 'isActive' | 'hasStarted' | 'capacity'> }) {
  if (!offering.isActive) return <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">Unavailable</span>;
  if (offering.hasStarted) return <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">Departed</span>;
  if (offering.remaining <= 0) return <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-700">Sold out</span>;
  const unit = offering.unitLabel === 'person' ? 'spot' : offering.unitLabel;
  const few = offering.remaining <= Math.max(3, Math.ceil(offering.capacity * 0.15));
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${few ? 'bg-amber-100 text-amber-800' : 'bg-teal-50 text-teal-800'}`}>
      {offering.remaining} {unit}
      {offering.remaining === 1 ? '' : 's'} left
    </span>
  );
}

const statusStyles: Record<string, string> = {
  Upcoming: 'bg-teal-50 text-teal-800 ring-teal-200',
  'In progress': 'bg-navy-50 text-navy-700 ring-navy-200',
  Completed: 'bg-slate-100 text-slate-700 ring-slate-200',
  Cancelled: 'bg-red-50 text-red-700 ring-red-200',
  'Payment failed': 'bg-amber-50 text-amber-800 ring-amber-200',
};
export function StatusBadge({ status }: { status: string }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ring-1 ${statusStyles[status] ?? 'bg-slate-100 text-slate-700 ring-slate-200'}`}>{status}</span>;
}

export function Stars({ value, className = '' }: { value: number; className?: string }) {
  return (
    <span className={`text-amber-500 ${className}`} aria-label={`${value} out of 5 stars`}>
      {'★'.repeat(Math.round(value))}
      <span className="text-slate-300">{'★'.repeat(5 - Math.round(value))}</span>
    </span>
  );
}

export function PageHeader({ title, subtitle, children, doodle }: { title: string; subtitle?: string; children?: ReactNode; doodle?: DoodleTheme }) {
  return (
    <div className={`relative mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between ${doodle ? 'md:min-h-28' : ''}`}>
      {doodle && <PageDoodles theme={doodle} />}
      <div className={`relative ${doodle ? 'md:max-w-[52%]' : ''}`}>
        <h1 className="text-2xl font-bold text-navy-900 sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-slate-600">{subtitle}</p>}
      </div>
      {children && <div className="relative">{children}</div>}
    </div>
  );
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="btn-ghost btn-sm mb-4 -ml-3 text-teal-700">
      <Icon name="arrow-left" className="h-3.5 w-3.5" /> {children}
    </Link>
  );
}
