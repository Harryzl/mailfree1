import type { ComponentProps } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { twMerge } from 'tailwind-merge'
import { clsx } from 'clsx'

// shadcn/ui Button pattern: Radix Slot + cva variants, kept in the app.
const buttonVariants = cva('inline-flex shrink-0 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4', {
  variants: {
    variant: {
      default: 'bg-primary text-white hover:bg-primary-hover',
      outline: 'border border-border bg-surface text-foreground hover:bg-muted',
      ghost: 'text-foreground hover:bg-muted',
    },
    size: { default: 'h-10 px-3.5', sm: 'h-8 px-2.5', icon: 'size-10' },
  },
  defaultVariants: { variant: 'default', size: 'default' },
})

export function Button({ className, variant, size, asChild, type, ...props }: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button'
  return <Comp className={twMerge(clsx(buttonVariants({ variant, size }), className))} type={asChild ? undefined : type ?? 'button'} {...props} />
}
