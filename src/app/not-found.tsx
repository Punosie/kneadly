import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-[70dvh] place-items-center px-6">
      <div className="max-w-[460px] text-center">
        <p className="font-display text-[64px] leading-none text-cobalt-600">404</p>
        <h1 className="font-display mt-3 text-[28px]">This page isn&apos;t on the menu</h1>
        <p className="mt-2 text-[15px] text-ink-3">The link may be old, or the record belongs to another account.</p>
        <Link href="/" className="mt-6 inline-flex h-10 items-center rounded-md bg-cobalt-600 px-4 text-sm font-medium text-white hover:bg-cobalt-700">
          Go to your home page
        </Link>
      </div>
    </main>
  );
}
