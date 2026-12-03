const variants = {
  primary:
    "bg-accent text-black hover:bg-accent-hover",

  secondary:
    "bg-surface-elevated text-foreground hover:bg-neutral-800",

  outline:
    "border border-border text-foreground hover:bg-surface-elevated",

  ghost:
    "text-secondary hover:text-foreground hover:bg-surface",
};

export default function Button({
  children,
  variant = "primary",
  className = "",
  type = "button",
  ...props
}) {
  return (
    <button
      type={type}
      className={`
        inline-flex items-center justify-center gap-2
        min-h-11 px-5 py-2.5
        rounded-md text-sm font-medium
        transition-colors duration-150
        disabled:opacity-50 disabled:cursor-not-allowed
        ${variants[variant]}
        ${className}
      `}
      {...props}
    >
      {children}
    </button>
  );
}