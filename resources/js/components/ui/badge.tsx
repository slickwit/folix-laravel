import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/lib/utils';

const badgeVariants = cva(
    'inline-flex items-center justify-center rounded-full border px-2.5 py-0.5 text-xs font-semibold w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive transition-[color,box-shadow] overflow-hidden',
    {
        variants: {
            variant: {
                default:
                    'border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary/90',
                secondary:
                    'border-border/80 bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/80',
                success:
                    'border-emerald-600/20 bg-status-success text-status-success-foreground dark:border-emerald-400/25',
                warning:
                    'border-amber-600/25 bg-status-warning text-status-warning-foreground dark:border-amber-400/25',
                danger: 'border-red-600/20 bg-status-danger text-status-danger-foreground dark:border-red-400/25',
                info: 'border-sky-600/20 bg-status-info text-status-info-foreground dark:border-sky-400/25',
                destructive:
                    'border-transparent bg-destructive text-white [a&]:hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60',
                outline:
                    'border-border/80 text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground',
                tag: 'rounded-md border-border bg-muted/90 px-2 py-0.5 text-[11px] font-medium text-foreground/85 dark:border-border dark:bg-secondary/80',
                tagAccent:
                    'rounded-md border-primary/25 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-accent-foreground gap-1.5 dark:border-primary/35 dark:bg-primary/15',
                tagWarning:
                    'rounded-md border-amber-600/25 bg-status-warning px-2 py-0.5 text-[11px] font-medium text-status-warning-foreground gap-1.5 dark:border-amber-400/30',
            },
        },
        defaultVariants: {
            variant: 'default',
        },
    },
);

function Badge({
    className,
    variant,
    asChild = false,
    ...props
}: React.ComponentProps<'span'> &
    VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
    const Comp = asChild ? Slot : 'span';

    return (
        <Comp
            data-slot="badge"
            className={cn(badgeVariants({ variant }), className)}
            {...props}
        />
    );
}

export { Badge, badgeVariants };
