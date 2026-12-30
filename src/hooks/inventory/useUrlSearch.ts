import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'

/** A list page's search and page, held in the URL, plus the not-yet-submitted search text. */
export function useUrlSearch() {
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.get('search') ?? ''
  const pageParam = Number(searchParams.get('page') ?? 1)
  const page = Number.isSafeInteger(pageParam) && pageParam > 0 ? pageParam : 1
  const [input, setInput] = useState(search)
  const [inputFor, setInputFor] = useState(search)
  if (inputFor !== search) {
    setInputFor(search)
    setInput(search)
  }

  // A new search drops the page.
  const submitSearch = () => setSearchParams(input ? { search: input } : {})

  const goToPage = (next: number) => setSearchParams(current => {
    const params = new URLSearchParams(current)
    params.set('page', String(next))
    return params
  })

  return { search, page, input, setInput, submitSearch, goToPage }
}
