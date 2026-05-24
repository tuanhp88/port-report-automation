export const Header = () => {
  return (
    <div className="fixed top-0 left-0 z-50 w-full pt-6 md:pt-9">
      <header className="container flex items-center justify-between">
        <div className="brand-gradient-wave text-sm font-black uppercase tracking-[0.18em] text-foreground md:text-base">
Port Operations Report Builder
        </div>
        <div className="rounded-full border px-4 py-2 text-[10px] font-bold uppercase tracking-[0.2em] backdrop-blur-[1px] theme-panel theme-text-soft">
          CATOS • VTOS • SMP
        </div>
      </header>
    </div>
  );
};
