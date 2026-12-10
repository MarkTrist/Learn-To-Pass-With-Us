import Link from "next/link";

export default function SignupPage() {
  return (
    <div className="card">
      <h1>Sign up</h1>
      <p className="muted">Choose which account you need — pupils and instructors sign up separately.</p>
      <p>
        <Link href="/pupil/signup"><button type="button">I&apos;m a pupil — sign up to learn</button></Link>
      </p>
      <p>
        <Link href="/instructor/signup"><button type="button" className="secondary">I&apos;m an instructor — sign up to teach</button></Link>
      </p>
      <p className="muted">Instructor sign-up needs the passcode set by the school.</p>
      <p>Already have an account? <Link href="/login">Log in</Link></p>
    </div>
  );
}
