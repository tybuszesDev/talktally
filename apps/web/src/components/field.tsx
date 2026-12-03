import { useId, type ComponentProps } from 'react';

import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';

interface FieldProps extends ComponentProps<typeof Input> {
  label: string;
  hint?: string;
}

/** A labelled input with an optional hint below it. */
export function Field({ label, hint, id, ...input }: FieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  return (
    <div className="space-y-2">
      <Label htmlFor={inputId}>{label}</Label>
      {/* 44 px high: the minimum touch target (DESIGN). */}
      <Input id={inputId} aria-describedby={hintId} className="h-11" {...input} />
      {hint ? (
        <p id={hintId} className="text-text-muted text-sm">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
