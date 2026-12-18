import "./globals.css";
import Link from "next/link";
import type { ReactNode } from "react";
import SessionSync from "../components/SessionSync";
import TermsModal from "../components/TermsModal";
import HeaderNav from "../components/HeaderNav";
import HeaderSession from "../components/HeaderSession";
import BrandName from "../components/BrandName";
import ServiceWorkerRegister from "../components/ServiceWorkerRegister";

export const metadata = {
  title: "Learn To Pass With Us — Driving School",
  description: "Book driving lessons, track your progress and message your instructor.",
  manifest: "/manifest.webmanifest",
  themeColor: "#0f2a44",
  appleWebApp: { capable: true, title: "Learn To Pass", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB">
      <body>
        <ServiceWorkerRegister />
        <SessionSync />
        <TermsModal />
        <header>
          <Link href="/" className="brand" aria-label="Learn To Pass With Us — home"><BrandName /></Link>
          <HeaderNav />
          <HeaderSession />
        </header>
        <main>{children}</main>
        <footer style={{ marginTop: 32, paddingTop: 16, borderTop: "1px solid #ddd" }}>
          <p className="muted">
            <Link href="/terms">Terms and Conditions</Link> · <Link href="/privacy">Privacy Policy</Link>
          </p>
        </footer>
      </body>
    </html>
  );
}
