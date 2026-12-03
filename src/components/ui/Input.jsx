export default function Input({
  label,
  id,
  name,
  error,
  className = "",
  ...props
}) {
  const inputId = id || name;

  return (
    <div className="flex flex-col gap-2">
      {label && (
        <label
          htmlFor={inputId}
          className="text-sm font-medium"
        >
          {label}
        </label>
      )}

      <input
        id={inputId}
        name={name}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${inputId}-error` : undefined}
        className={`
          w-full h-11 px-3
          bg-surface border rounded-md
          text-sm text-foreground
          placeholder:text-muted
          focus:outline-none focus:border-accent
          focus:ring-1 focus:ring-accent
          transition-colors duration-150
          ${error ? "border-error" : "border-border"}
          ${className}
        `}
        {...props}
      />

      {error && (
        <p id={`${inputId}-error`} className="text-xs text-error">
          {error}
        </p>
      )}
    </div>
  );
}