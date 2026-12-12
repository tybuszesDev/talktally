import { useId, type ComponentProps } from 'react';
import { cn } from 'cn';

import { Label } from '#components/ui/label';

interface SelectFieldProps extends ComponentProps<'select'> {
  label: string;
  hint?: string;
}

/**
 * A labelled native select with an optional hint below it. The browser's own list stays
 * accessible and works with long lists such as time zones.
 */
export function SelectField({ label, hint, id, className, children, ...select }: SelectFieldProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const hintId = hint ? `${selectId}-hint` : undefined;
  return (
    <div className="space-y-2">
      <Label htmlFor={selectId}>{label}</Label>
      {/* 44 px high: the minimum touch target (DESIGN). */}
      <select
        id={selectId}
        aria-describedby={hintId}
        className={cn(
          'border-input focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full min-w-0 rounded-md border bg-transparent px-2.5 text-base outline-none focus-visible:ring-3 md:text-sm',
          className,
        )}
        {...select}
      >
        {children}
      </select>
      {hint ? (
        <p id={hintId} className="text-text-muted text-sm">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
