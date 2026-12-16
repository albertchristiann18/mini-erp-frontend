import { useController } from "react-hook-form"
import type { Control } from "react-hook-form"
import type { z } from "zod"
import { Input } from "../../../components/ui/input"
import { formatIDR } from "../../../lib/utils"
import { creditSchema, type choicesSchema } from "./fieldConfig"

interface Props {
  row: { detail_id: string; shortfall_amount: string }
  name: string
  control: Control<z.infer<typeof choicesSchema>>
}

export function ShortReceiptChoices({ row, name, control }: Props) {
  const { field: resolution } = useController({ control, name: `choices.${row.detail_id}.resolution`, defaultValue: "" })
  const { field: credit } = useController({ control, name: `choices.${row.detail_id}.credit_amount` })
  const amount = credit.value ?? row.shortfall_amount
  const error = creditSchema.safeParse(amount)
  return <div className="space-y-2">
    <p className="text-sm">{name}: {formatIDR(row.shortfall_amount as `${number}`, 2)}</p>
    <label className="block text-sm">Resolution for {name}
      <select {...resolution} className="block w-full border rounded p-2">
        <option value="">Choose a resolution</option><option value="SPREAD">Spread</option><option value="CREDIT">Credit</option><option value="LOSS">Loss</option>
      </select>
    </label>
    {resolution.value === "CREDIT" && <>
      <label className="block text-sm">Credit amount for {name}
        <Input {...credit} value={amount} aria-invalid={!error.success} />
      </label>
      {!error.success && <p role="alert" className="text-sm text-destructive">{error.error.issues[0].message}</p>}
    </>}
  </div>
}
