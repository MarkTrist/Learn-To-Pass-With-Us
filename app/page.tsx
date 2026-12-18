import Image from "next/image";
import Link from "next/link";
import InstructorStatus from "../components/InstructorStatus";
import PricesSection from "../components/PricesSection";
import HomeRedirect from "../components/HomeRedirect";
import BrandName from "../components/BrandName";

export default function Home() {
  return (
    <>
      <HomeRedirect />
      <section className="hero">
        <h1 className="hero-title"><BrandName /></h1>
        <p>Patient, friendly driving lessons — book online, pay by card or cash, and track your progress to test day.</p>
        <InstructorStatus />
        {/* public/car.jpg is a likeness of Mark's black 2007 VW Golf GTI.
            Replace it with a real photo of the tuition car before going live. */}
        <p>
          <Link href="/pupil/signup"><button type="button" className="btn-primary">Sign up as a pupil</button></Link>{" "}
          <Link href="/instructor/login"><button type="button" className="secondary">Instructor log in</button></Link>
        </p>
      <section className="grid">
        <div className="card"><h2><Link href="/book">Book online</Link></h2><p>See real availability and pick a time that suits you.</p><p><Link href="/book">Book a lesson →</Link></p></div>
        <div className="card"><h2><Link href="/progress">Track your progress</Link></h2><p>Your instructor updates your progress after every lesson, so you can see what&apos;s next.</p><p><Link href="/progress">See your progress →</Link></p></div>
        <div className="card"><h2><Link href="/messages">Message your instructor</Link></h2><p>Ask questions and confirm pickups in one place.</p><p><Link href="/messages">Send a message →</Link></p></div>
      </section>
        <Image src="/car.jpg" alt="Black 2007 VW Golf GTI — Learn To Pass With Us tuition car (likeness, to be replaced with a real photo)" width={1792} height={1344} priority />
        <p className="muted">Tuition car: black 2007 VW Golf GTI. Photo shown is a likeness — a real photo will replace it.</p>
      </section>
      <PricesSection />
      <section className="card">
        <h2>How it works</h2>
        <ol>
          <li>Sign up as a pupil and agree to the terms.</li>
          <li>Get your DVLA check code, and bring your provisional licence to your first lesson.</li>
          <li>Book a lesson — pay by card with Stripe, or choose cash.</li>
          <li>Add the lesson to your calendar (Google, iCloud or Outlook).</li>
        </ol>
        <p><Link href="/licence">Licence &amp; DVLA check code →</Link></p>
      </section>
    </>
  );
}
