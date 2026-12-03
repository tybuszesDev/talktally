import type { ComponentProps } from 'react';

const variants = {
  primary: 'bg-text text-background hover:bg-text/85',
  outline: 'border-border bg-background hover:bg-surface border',
  ghost: 'hover:bg-surface',
} as const;

interface ButtonProps extends ComponentProps<'button'> {
  variant?: keyof typeof variants;
}

/** A button at least 44 px high, the minimum touch target (DESIGN). */
export function Button({ variant = 'primary', type = 'button', className, ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={[
        'focus-visible:ring-text-muted/50 inline-flex h-11 items-center justify-center rounded-md px-4 text-sm font-medium outline-none focus-visible:ring-3 disabled:pointer-events-none disabled:opacity-50',
        variants[variant],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    />
  );
}
