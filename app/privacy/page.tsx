export default function PrivacyPage() {
  return (
    <div className="card">
      <h1>Privacy Policy — Learn To Pass With Us</h1>
      <p className="muted">Last updated: 9 December 2026</p>
      <p>
        Learn To Pass With Us is run by Mark Trist. This policy explains what
        personal information we collect when you use this website, why we
        need it, who sees it, and what rights you have over it. If you have
        any questions about it, contact Mark at{" "}
        <a href="mailto:marktrist.adi@gmail.com">marktrist.adi@gmail.com</a>.
      </p>

      <h2>1. What we collect</h2>
      <p>When you sign up and use the site, we collect:</p>
      <ul>
        <li>Your name and email address, and your password (stored securely, never shared).</li>
        <li>Your home address, and any pickup or drop-off addresses you add for lessons.</li>
        <li>Your lesson bookings, messages with your instructor, and your progress notes.</li>
        <li>Your provisional licence details if you upload them, including any DVLA check code you share with your instructor.</li>
        <li>Your theory test pass date and your practical test date and time, if you add them.</li>
        <li>Whether your instructor has checked your licence details and your eyesight in person.</li>
      </ul>
      <p>
        If you sign in with Google, Google shares your name, email address
        and profile picture with us so we can create your account. We do not
        see your Google password.
      </p>

      <h2>2. How we use it</h2>
      <p>We use your information only to run your driving lessons:</p>
      <ul>
        <li>To book, amend and cancel lessons, and to show your instructor where to pick you up and drop you off.</li>
        <li>To let you and your instructor message each other and track your progress towards your test.</li>
        <li>To add lessons to your calendar and to your instructor&apos;s booked-lessons calendar.</li>
        <li>To check your licence and theory test details where the law or your test requires it.</li>
      </ul>
      <p>We do not sell your information, and we do not use it for advertising.</p>

      <h2>3. Payments</h2>
      <p>
        Card payments are taken by Stripe. Your card details go directly to
        Stripe — we never see or store your full card number. Stripe has its
        own privacy policy, which applies to the payment itself. Cash payments
        are recorded on the site only as &ldquo;cash due&rdquo; or &ldquo;paid&rdquo;.
      </p>

      <h2>4. Who sees your information</h2>
      <p>
        Your instructor (Mark Trist) can see the details you provide so he can
        teach you. Nobody else at the driving school sees your information.
        Our service providers see only what they need to do their job:
      </p>
      <ul>
        <li>Stripe — to take card payments.</li>
        <li>Google — to sign you in, and to read and write calendar events for your lessons, if you use those features.</li>
        <li>Vercel — where this website is hosted.</li>
      </ul>
      <p>We will only share your information with anyone else if the law requires it.</p>

      <h2>5. How long we keep it</h2>
      <p>
        We keep your information while you have an account with us. When you
        delete your account (from Settings), your account, lessons, messages
        and licence details are deleted. We may keep a record of payments for
        as long as the law requires us to keep financial records.
      </p>

      <h2>6. Your rights</h2>
      <p>Under UK data protection law, you can:</p>
      <ul>
        <li>Ask for a copy of the information we hold about you.</li>
        <li>Ask us to correct anything that is wrong.</li>
        <li>Ask us to delete your information, or to stop using it in a particular way.</li>
        <li>Ask us to send your information to you in a portable format.</li>
      </ul>
      <p>
        To do any of these, contact Mark at{" "}
        <a href="mailto:marktrist.adi@gmail.com">marktrist.adi@gmail.com</a>.
        You also have the right to complain to the Information
        Commissioner&apos;s Office (ICO) at{" "}
        <a href="https://ico.org.uk" target="_blank" rel="noreferrer">ico.org.uk</a>{" "}
        if you think we have handled your information badly.
      </p>

      <h2>7. Cookies</h2>
      <p>
        This website uses only the cookies and local storage it needs to keep
        you signed in and to remember your bookings. We do not use advertising
        or tracking cookies.
      </p>

      <h2>8. Changes to this policy</h2>
      <p>
        If this policy changes, we will update the date at the top of this
        page. If a change affects how we use your information, we will let
        you know when you next sign in.
      </p>
    </div>
  );
}
