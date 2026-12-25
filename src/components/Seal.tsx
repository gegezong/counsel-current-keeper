export function Seal({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-md bg-seal font-serif font-bold text-seal-foreground ring-1 ring-inset ring-seal-foreground/50 ${className}`}
      aria-hidden="true"
    >
      法
    </span>
  );
}
