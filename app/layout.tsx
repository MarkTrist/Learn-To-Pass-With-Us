import "./globals.css";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata = {
  title: "Learn To Pass With Us — Driving School",
  description: "Book driving lessons, track your progress and message your instructor.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB">
      <body>
        <header>
          <Link href="/" className="brand">Learn To Pass With Us</Link>
          <Link href="/book">Book a lesson</Link>
          <Link href="/schedule">Schedule</Link>
          <Link href="/progress">Progress</Link>
          <Link href="/messages">Messages</Link>
          <Link href="/licence">Licence</Link>
          <Link href="/dashboard">Dashboard</Link>
          <Link href="/login">Log in</Link>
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
