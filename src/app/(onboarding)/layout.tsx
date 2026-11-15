/* eslint-disable @next/next/no-img-element */
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-paper">
        <div className="mx-auto flex h-16 max-w-[880px] items-center gap-3 px-6">
          <img src="/brand/craev-foods.png" alt="Craev Foods" className="h-8 w-auto" />
          <span className="h-6 w-px bg-line" aria-hidden />
          <span className="text-[13.5px] text-ink-3">Wise Knead Bakes Private Limited</span>
        </div>
      </header>
      <main className="mx-auto max-w-[880px] px-6 py-10">{children}</main>
    </div>
  );
}
