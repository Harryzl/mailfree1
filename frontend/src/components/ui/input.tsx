import type { ComponentProps } from 'react'
import { twMerge } from 'tailwind-merge'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={twMerge('h-10 min-w-0 rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none placeholder:text-subtle focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/20', className)} {...props} />
}
