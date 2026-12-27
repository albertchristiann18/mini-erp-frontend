import { Badge } from '../../../components/ui/badge'
import { Button } from '../../../components/ui/button'
import { Empty } from '../../../components/ui/queryPrimitives'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../../components/ui/table'
import { useSetMirrorActive } from '../../../hooks/api/inventory'
import { serverMessage, type ApiError } from '../../../lib/errors'
import { toast } from '../../../lib/toast'
import type { Product } from '../../../types/inventory'

interface MirrorListProps {
  mirrors: Product['mirrors']
  isStaff: boolean
}

export function MirrorList({ mirrors, isStaff }: MirrorListProps) {
  const setActive = useSetMirrorActive()

  return (
    <div className="rounded-lg border bg-card">
      <div className="p-4 border-b">
        <h2 className="font-semibold">Also sold from</h2>
      </div>
      {mirrors.length === 0 ? (
        <Empty message="No other entity sells this product" />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Entity</TableHead>
              <TableHead>Status</TableHead>
              {isStaff && <TableHead className="w-28" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {mirrors.map(mirror => {
              const action = mirror.is_active ? 'Stop' : 'Resume'
              return (
                <TableRow key={mirror.id}>
                  <TableCell className="font-medium">{mirror.business_entity_name}</TableCell>
                  <TableCell>
                    <Badge variant={mirror.is_active ? 'success' : 'secondary'}>{mirror.is_active ? 'Active' : 'Stopped'}</Badge>
                  </TableCell>
                  {isStaff && (
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={`${action} ${mirror.business_entity_name}`}
                        disabled={setActive.isPending}
                        onClick={() => setActive.mutate(
                          { id: mirror.id, is_active: !mirror.is_active },
                          { onError: err => toast.error(serverMessage(err as unknown as ApiError)) },
                        )}
                      >
                        {action}
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}
    </div>
  )
}
