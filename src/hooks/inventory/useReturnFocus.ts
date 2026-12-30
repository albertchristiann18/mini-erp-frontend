import { useRef } from 'react'

/** For dialogs with no DialogTrigger, where Radix cannot tell where focus came from. */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null)
  const rememberOpener = (element: HTMLElement) => {
    opener.current = element
  }
  const returnFocus = (event: Event) => {
    event.preventDefault()
    opener.current?.focus()
  }
  return { rememberOpener, returnFocus }
}
