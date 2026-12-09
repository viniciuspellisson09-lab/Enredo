/** Marca do aplicativo, igual ao ícone do instalador. */
export function AppMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1024 1024" aria-hidden="true" className={className}>
      <rect width="1024" height="1024" rx="224" className="fill-primary" />
      <g className="fill-primary-foreground">
        <rect x="312" y="272" width="96" height="480" rx="20" />
        <rect x="312" y="272" width="400" height="96" rx="20" />
        <rect x="312" y="464" width="304" height="96" rx="20" />
        <rect x="312" y="656" width="400" height="96" rx="20" />
      </g>
    </svg>
  );
}
