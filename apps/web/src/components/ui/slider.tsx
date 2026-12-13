import type * as React from 'react';
import { cn } from 'cn';
import { Slider as SliderPrimitive } from 'radix-ui';

/**
 * A slider with one thumb, styled with the design tokens: a hairline track, a black range and a
 * white thumb. The row is 44 px high, the minimum touch target (DESIGN). `thumbProps` reach the
 * thumb, which is the element with `role="slider"`, for its label and test ID.
 * https://www.radix-ui.com/primitives/docs/components/slider
 */
function Slider({
  className,
  thumbProps,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root> & {
  thumbProps?: React.ComponentProps<typeof SliderPrimitive.Thumb> & { 'data-testid'?: string };
}) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      className={cn(
        'relative flex h-11 w-full touch-none items-center select-none data-disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="bg-border relative h-1 w-full grow overflow-hidden rounded-full"
      >
        <SliderPrimitive.Range data-slot="slider-range" className="bg-text absolute h-full" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        data-slot="slider-thumb"
        className="border-text bg-background focus-visible:ring-ring/50 block size-5 rounded-full border outline-none focus-visible:ring-3"
        {...thumbProps}
      />
    </SliderPrimitive.Root>
  );
}

export { Slider };
