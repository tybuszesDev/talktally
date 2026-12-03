import { useId, type ComponentProps } from 'react';

interface FieldProps extends ComponentProps<'input'> {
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
      <label htmlFor={inputId} className="block text-sm leading-none font-medium">
        {label}
      </label>
      {/* 44 px high: the minimum touch target (DESIGN). */}
      <input
        id={inputId}
        aria-describedby={hintId}
        className="border-border focus-visible:border-text-muted focus-visible:ring-text-muted/50 h-11 w-full min-w-0 rounded-md border bg-transparent px-3 text-base outline-none focus-visible:ring-3"
        {...input}
      />
      {hint ? (
        <p id={hintId} className="text-text-muted text-sm">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
