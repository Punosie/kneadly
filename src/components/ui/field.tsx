import { forwardRef, useId } from "react";
import { cn } from "@/lib/cn";

const control =
  "w-full rounded-md border border-line-strong bg-paper px-3 text-[14px] text-ink placeholder:text-ink-4 transition-[border-color,box-shadow] duration-150 hover:border-ink-4 focus:border-cobalt-500 focus:outline-none focus:ring-3 focus:ring-cobalt-500/15 disabled:bg-flour disabled:text-ink-3 aria-[invalid=true]:border-brick aria-[invalid=true]:ring-brick/10";

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} className={cn(control, "h-10", className)} suppressHydrationWarning {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, rows = 3, ...props }, ref) {
    return <textarea ref={ref} rows={rows} className={cn(control, "py-2 leading-relaxed", className)} {...props} />;
  },
);

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...props },
  ref,
) {
  return (
    <select
      ref={ref}
      className={cn(
        control,
        "h-10 appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 20 20%22 fill=%22%235A6478%22><path d=%22M5.5 7.5 10 12l4.5-4.5%22 stroke=%22%235A6478%22 stroke-width=%221.6%22 fill=%22none%22 stroke-linecap=%22round%22/></svg>')] bg-[length:18px] bg-[right_10px_center] bg-no-repeat pr-9",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
});

export function Field({
  label,
  hint,
  error,
  required,
  className,
  children,
  htmlFor,
}: {
  label: string;
  hint?: React.ReactNode;
  error?: string;
  required?: boolean;
  className?: string;
  children: (id: string, describedBy: string | undefined) => React.ReactNode;
  htmlFor?: string;
}) {
  const auto = useId();
  const id = htmlFor ?? auto;
  const descId = error || hint ? `${id}-desc` : undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-ink-2">
        {label}
        {required ? <span className="text-ink-4"> (required)</span> : null}
      </label>
      {children(id, descId)}
      {error ? (
        <p id={descId} className="text-[12.5px] text-brick" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={descId} className="text-[12.5px] text-ink-3">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Text input wired to a field error map. */
export function TextField({
  label,
  name,
  errors,
  hint,
  required,
  className,
  ...input
}: {
  label: string;
  name: string;
  errors?: Record<string, string>;
  hint?: React.ReactNode;
  required?: boolean;
  className?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "name">) {
  const error = errors?.[name];
  return (
    <Field label={label} hint={hint} error={error} required={required} className={className}>
      {(id, desc) => (
        <Input id={id} name={name} aria-invalid={error ? true : undefined} aria-describedby={desc} required={required} {...input} />
      )}
    </Field>
  );
}

export function Checkbox({
  label,
  description,
  className,
  ...props
}: { label: React.ReactNode; description?: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-2.5 text-sm", className)}>
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-cobalt-600" {...props} />
      <span>
        <span className="text-ink">{label}</span>
        {description ? <span className="block text-[12.5px] text-ink-3">{description}</span> : null}
      </span>
    </label>
  );
}
