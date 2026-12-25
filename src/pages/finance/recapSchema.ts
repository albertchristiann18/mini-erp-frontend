import { z } from 'zod'
import { momentPattern } from '../../hooks/finance/useRecapTransfer'
import { manualDirections } from './recapOptions'

export const formSchema = z.object({
  cash_account: z.string().min(1, 'Select a cash account.'),
  occurred_at: z.string().refine(value => momentPattern.test(value), 'Enter a date and time.'),
  category: z.string().refine(category => Object.hasOwn(manualDirections, category), 'Select a category.'),
  subcategory: z.string(),
  direction: z.enum(['IN', 'OUT']),
  to_account: z.string(),
  purpose: z.enum(['', 'PAY_BACK_STOCK', 'LOAN']),
  label: z.string().max(255),
  amount: z.string().regex(/^\d{1,16}(\.\d{1,2})?$/, 'Enter a positive amount with up to two decimal places.')
    .refine(amount => /[1-9]/.test(amount), 'Enter a positive amount.'),
}).superRefine((values, context) => {
  if (values.category === 'TRANSFER') return
  if (!values.subcategory) context.addIssue({ code: 'custom', path: ['subcategory'], message: 'Select a subcategory.' })
  if (!manualDirections[values.category]?.includes(values.direction)) {
    context.addIssue({ code: 'custom', path: ['direction'], message: 'Select a direction for this category.' })
  }
})
