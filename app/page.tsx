import Image from "next/image";
import Link from "next/link";
import TermsModal from "../components/TermsModal";
import InstructorStatus from "../components/InstructorStatus";

export default function Home() {
  return (
    <>
      <TermsModal />
      <section className="hero">
        <h1>Learn To Pass With Us</h1>
        <p>Patient, friendly driving lessons — book online, pay by card or cash, and track your progress to test day.</p>
        <InstructorStatus />
        {/* public/car.jpg is a likeness of Mark's black 2007 VW Golf GTI.
            Replace it with a real photo of the tuition car before going live. */}
        <Image src="/car.jpg" alt="Black 2007 VW Golf GTI — Learn To Pass With Us tuition car (likeness, to be replaced with a real photo)" width={1792} height={1344} priority />
        <p className="muted">Tuition car: black 2007 VW Golf GTI. Photo shown is a likeness — a real photo will replace it.</p>
        <p>
          <Link href="/book"><button type="button">Book a lesson</button></Link>{" "}
          <Link href="/pupil/signup"><button type="button" className="secondary">Sign up as a pupil</button></Link>{" "}
          <Link href="/instructor/login"><button type="button" className="secondary">Instructor log in</button></Link>
        </p>
      </section>
      <section className="grid">
        <div className="card"><h2>Book online</h2><p>See real availability, pick a time, and pay by card or cash on the day.</p></div>
        <div className="card"><h2>Track your progress</h2><p>Your instructor updates your progress after every lesson, so you can see what&apos;s next.</p></div>
        <div className="card"><h2>Message your instructor</h2><p>Ask questions and confirm pickups in one place.</p></div>
      </section>
      <section className="card">
        <h2>Prices</h2>
        <p>1 hour £40 · 1.5 hours £60 · 2 hours £80. Lessons run 7am–6pm. Your instructor may set a different price for you — that price is applied when you book.</p>
      </section>
      <section className="card">
        <h2>How it works</h2>
        <ol>
          <li>Sign up as a pupil and agree to the terms.</li>
          <li>Upload your licence details and get your DVLA check code.</li>
          <li>Book a lesson — pay by card with Stripe, or choose cash.</li>
          <li>Add the lesson to your calendar (Google, iCloud or Outlook).</li>
        </ol>
        <p><Link href="/licence">Licence &amp; DVLA check code →</Link></p>
      </section>
    </>
  );
}
