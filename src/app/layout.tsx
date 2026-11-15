import type { Metadata, Viewport } from "next";
import { Fraunces, IBM_Plex_Sans } from "next/font/google";
import { Toaster } from "sonner";
import { ClientErrorReporter } from "@/components/client-error-reporter";
import "./globals.css";

const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  axes: ["SOFT", "WONK", "opsz"],
  variable: "--font-fraunces",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Wise Knead Bakes", template: "%s | Wise Knead Bakes" },
  description: "Order fresh bakes for every branch and track deliveries and invoices with Wise Knead Bakes.",
  icons: { icon: "/brand/icon.svg" },
};

export const viewport: Viewport = { themeColor: "#1F4799" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-IN" className={`${plex.variable} ${fraunces.variable}`}>
      <body>
        {children}
        <Toaster
          position="bottom-right"
          toastOptions={{ classNames: { toast: "!rounded-[10px] !font-sans !shadow-pop" } }}
        />
        <ClientErrorReporter />
      </body>
    </html>
  );
}
