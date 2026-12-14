/** Pena do ícone de janela em tamanho pequeno, nas cores do tema. */
export function AppMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1024 1024" aria-hidden="true" className={className}>
      <rect width="1024" height="1024" rx="224" className="fill-primary" />
      <path
        className="fill-primary-foreground"
        d="M 202 877 C 305 645 487 445 699 295 C 521 368 339 520 242 716 C 234 488 391 346 550 265 C 672 204 754 206 877 162 C 860 289 796 379 678 412 C 639 424 606 440 573 482 C 644 448 691 495 759 451 C 696 542 644 555 558 571 C 519 576 495 588 462 624 C 513 612 546 612 577 620 C 524 689 422 677 358 730 C 306 773 268 841 202 877 Z"
      />
    </svg>
  );
}
