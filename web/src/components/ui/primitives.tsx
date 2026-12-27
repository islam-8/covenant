import { type ButtonHTMLAttributes, type InputHTMLAttributes, type HTMLAttributes, forwardRef, type ReactNode } from 'react';
import clsx from 'clsx';

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }>(
  ({ className, variant = 'primary', ...props }, ref) => (
    <button
      ref={ref}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none',
        variant === 'primary' && 'bg-brand-600 text-white hover:bg-brand-700',
        variant === 'secondary' && 'bg-white text-slate-900 border border-slate-300 hover:bg-slate-50',
        variant === 'ghost' && 'text-slate-600 hover:bg-slate-100',
        variant === 'danger' && 'bg-red-600 text-white hover:bg-red-700',
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = 'Button';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={clsx('rounded-xl border border-slate-200 bg-white p-5 shadow-sm', className)} {...props} />;
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { error?: string }>(
  ({ className, error, ...props }, ref) => (
    <div className="flex flex-col gap-1">
      <input ref={ref} className={clsx('rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-300', error ? 'border-red-400' : 'border-slate-300', className)} {...props} />
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  ),
);
Input.displayName = 'Input';

const BADGE_TONES: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700',
  ACTIVE: 'bg-emerald-100 text-emerald-700',
  EXPIRED: 'bg-amber-100 text-amber-700',
  TERMINATED: 'bg-slate-200 text-slate-500',
  UPCOMING: 'bg-blue-100 text-blue-700',
  ACTION_TAKEN: 'bg-emerald-100 text-emerald-700',
  MISSED: 'bg-red-100 text-red-700',
  DISMISSED: 'bg-slate-100 text-slate-500',
  default: 'bg-slate-100 text-slate-700',
};

export function Badge({ tone, children }: { tone?: string; children: ReactNode }) {
  return <span className={clsx('inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium', BADGE_TONES[tone ?? 'default'] ?? BADGE_TONES.default)}>{children}</span>;
}

export function Toast({ message, tone = 'info', onDismiss }: { message: string; tone?: 'info' | 'error' | 'success'; onDismiss: () => void }) {
  return (
    <div className={clsx('flex items-center justify-between gap-4 rounded-lg px-4 py-3 text-sm shadow-lg', tone === 'error' && 'bg-red-600 text-white', tone === 'success' && 'bg-emerald-600 text-white', tone === 'info' && 'bg-slate-900 text-white')}>
      <span>{message}</span>
      <button onClick={onDismiss} className="text-white/70 hover:text-white">✕</button>
    </div>
  );
}
