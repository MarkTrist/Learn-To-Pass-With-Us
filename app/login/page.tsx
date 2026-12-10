import Link from "next/link";

export default function LoginPage() {
  return (
    <div className="card">
      <h1>Log in</h1>
      <p className="muted">Choose which account you are logging in to — pupils and instructors log in separately.</p>
      <p>
        <Link href="/pupil/login"><button type="button">Pupil log in</button></Link>
      </p>
      <p>
        <Link href="/instructor/login"><button type="button" className="secondary">Instructor log in</button></Link>
      </p>
      <p>No account yet? <Link href="/signup">Sign up</Link></p>
    </div>
  );
}
