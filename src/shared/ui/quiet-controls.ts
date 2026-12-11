/** Controle "silencioso": parece texto até receber o cursor ou o foco. */
export const quietControl = [
  'w-full rounded-sm border border-transparent bg-transparent px-2 py-1 -mx-2 text-foreground',
  'transition-colors outline-none placeholder:text-muted-foreground/70',
  'hover:border-border focus-visible:border-ring focus-visible:bg-background',
  'aria-invalid:border-destructive',
  'disabled:cursor-default disabled:text-muted-foreground disabled:hover:border-transparent',
].join(' ');

/** O mesmo controle, para listas de escolha. */
export const quietSelect = `${quietControl} enredo-select cursor-pointer pr-7`;
