interface Props {
  number: string | null
  typed: string | null
}

export function OrderNumber({ number, typed }: Props) {
  return <>
    {number}
    {/* w-max keeps auto table layout from squeezing the column once break-all allows one-char wraps */}
    {typed?.trim() && typed !== number ? <div className="w-max max-w-48 break-all text-xs text-muted-foreground">{typed}</div> : null}
  </>
}
