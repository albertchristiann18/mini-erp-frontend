interface FormFieldProps {
  label: string
  error?: React.ReactNode
  children: React.ReactNode
  required?: boolean
  /** Id of the control: ties the label to it and names the error `<htmlFor>-error`. */
  htmlFor?: string
}

export function FormField({ label, error, children, required, htmlFor }: FormFieldProps) {
  return (
    <div className="space-y-1">
      <label className="text-sm font-medium text-foreground" htmlFor={htmlFor}>
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>
      {children}
      {error && <p className="text-xs text-red-500" id={htmlFor && `${htmlFor}-error`}>{error}</p>}
    </div>
  )
}
