import { cn } from '../../lib/utils'

interface MirrorStockNoteProps {
  entityName: string
  className?: string
}

export function MirrorStockNote({ entityName, className }: MirrorStockNoteProps) {
  return <span className={cn('block text-sm text-muted-foreground', className)}>Sells from {entityName}&apos;s stock</span>
}
