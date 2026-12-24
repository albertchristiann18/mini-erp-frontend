import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '../../components/ui/button'
import { Empty } from '../../components/ui/queryPrimitives'

export function OpeningsPrompt({ entity }: { entity?: string }) {
  const [search] = useSearchParams()
  const setupSearch = new URLSearchParams(search)
  if (entity) setupSearch.set('entity', entity)
  return (
    <div className="grid justify-items-center gap-2 py-12">
      {entity ? (
        <Button asChild variant="outline">
          <Link to={{ pathname: '/finance/openings', search: setupSearch.toString() }}>
            Set up openings
          </Link>
        </Button>
      ) : <Empty message="Select a business entity to set up openings." />}
    </div>
  )
}
