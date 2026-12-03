export default function Textarea({
  label,
  id,
  name,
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

      <textarea
        id={inputId}
        name={name}
        className={`
          w-full min-h-36 px-3 py-3
          bg-surface border border-border
          rounded-md resize-y
          text-sm text-foreground
          placeholder:text-muted
          focus:outline-none focus:border-accent
          focus:ring-1 focus:ring-accent
          transition-colors duration-150
          ${className}
        `}
        {...props}
      />
    </div>
  );
}