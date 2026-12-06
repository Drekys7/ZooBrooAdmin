import type { HTMLAttributes, ReactNode } from 'react'

/** Dialog: modal window over the editor. Page: the same content as a section of the admin. */
export type FrameLayout = 'dialog' | 'page'

interface DialogFrameProps extends Omit<HTMLAttributes<HTMLElement>, 'className'> {
  layout?: FrameLayout
  className: string
  backdropClassName?: string
  labelledBy: string
  onDismiss: () => void
  children: ReactNode
}

export function DialogFrame({ layout = 'dialog', className, backdropClassName, labelledBy, onDismiss, children, ...sectionProps }: DialogFrameProps) {
  if (layout === 'page') {
    return (
      <div className="page-frame">
        <section className={`modal is-page ${className}`} aria-labelledby={labelledBy} {...sectionProps}>{children}</section>
      </div>
    )
  }
  return (
    <div className={`modal-backdrop${backdropClassName ? ` ${backdropClassName}` : ''}`} role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onDismiss()}>
      <section className={`modal ${className}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy} {...sectionProps}>{children}</section>
    </div>
  )
}
