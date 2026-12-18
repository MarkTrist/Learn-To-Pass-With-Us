import "./globals.css";
import Link from "next/link";
import type { ReactNode } from "react";
import SessionSync from "../components/SessionSync";
import TermsModal from "../components/TermsModal";
import HeaderNav from "../components/HeaderNav";
import HeaderSession from "../components/HeaderSession";
import BrandName from "../components/BrandName";

export const metadata = {
  title: "Learn To Pass With Us — Driving School",
  description: "Book driving lessons, track your progress and message your instructor.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB">
      <body>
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
