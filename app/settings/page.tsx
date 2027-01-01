"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AddressInput from "../../components/AddressInput";
import PasskeySettings from "../../components/PasskeySettings";
import NotificationsButton from "../../components/NotificationsButton";
import SlotAlertsToggle from "../../components/SlotAlertsToggle";
import type { InstructorStatus } from "../../lib/types";
import {
  clearSession,
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../../lib/client-session";

interface SavedAddress {
  label: string;
  address: string;
}

export default function SettingsPage() {
  const [session, setSession] = useState<ClientSession | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<InstructorStatus | null>(null);
  const [statusMessage, setStatusMessage] = useState("");

  // Lesson prices (instructor, trainee/ADI only) — kept as strings
  // so the inputs can be cleared while typing; validated on save.
  // The defaults are only shown once the settings fetch has
  // resolved (the inputs render only when the status is known),
  // by which point the saved prices have replaced them.
  const [priceInputs, setPriceInputs] = useState<Record<number, string>>({
    60: "40",
    90: "60",
    120: "80",
  });
  const [pricesMessage, setPricesMessage] = useState("");
  const [savingPrices, setSavingPrices] = useState(false);

  // Automatic welcome message (instructor) — sent through Messages
  // to each new pupil at signup. Blank switches it off.
  const [welcomeMessage, setWelcomeMessage] = useState("");
  const [welcomeLoaded, setWelcomeLoaded] = useState(false);
  const [welcomeStatus, setWelcomeStatus] = useState("");
  const [savingWelcome, setSavingWelcome] = useState(false);

  // Tuition car details (instructor) — shown to signed-in pupils
  // for temporary learner insurance; never public.
  const [car, setCar] = useState({ makeModel: "", colour: "", year: "", transmission: "", registration: "", modifications: "", supervisor: "" });
  const [carLoaded, setCarLoaded] = useState(false);
  const [carStatus, setCarStatus] = useState("");
  const [savingCar, setSavingCar] = useState(false);

  // Pupil details (only loaded for pupils).
  const [pupilLoading, setPupilLoading] = useState(false);
  const [pupilName, setPupilName] = useState("");
  const [homeAddress, setHomeAddress] = useState("");
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [newLabel, setNewLabel] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [detailsMessage, setDetailsMessage] = useState("");

  // The signed-in user can change without a reload — e.g.
  // SessionSync replacing a stale record after a Google sign-in —
  // so re-read the session whenever it changes.
  useEffect(() => {
    setSession(readSession());
    setSessionChecked(true);
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        setStatus(
          d.instructorStatus === "trainee" || d.instructorStatus === "adi"
            ? d.instructorStatus
            : "free",
        );
        if (typeof d.welcomeMessage === "string") {
          setWelcomeMessage(d.welcomeMessage);
          setWelcomeLoaded(true);
        }
        if (d.prices) {
          setPriceInputs({
            60: String(d.prices[60] ?? 40),
            90: String(d.prices[90] ?? 60),
            120: String(d.prices[120] ?? 80),
          });
        }
      })
      .catch(() => setStatus("free"));
  }, []);

  useEffect(() => {
    if (session?.role !== "instructor" || !session?.id) return;
    fetch(`/api/car-details?userId=${encodeURIComponent(session.id)}`)
      .then((r) => r.json()).then((d) => { if (d.carDetails) { setCar(d.carDetails); setCarLoaded(true); } }).catch(() => {});
  }, [session?.id, session?.role]);

  useEffect(() => {
    if (session?.role !== "pupil" || !session?.id) return;
    setPupilLoading(true);
    fetch(`/api/pupil?pupilId=${encodeURIComponent(session.id)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.pupil) {
          setPupilName(d.pupil.name || "");
          setHomeAddress(d.pupil.homeAddress || "");
          setSavedAddresses(d.pupil.savedAddresses || []);
        }
      })
      .catch(() => {})
      .finally(() => setPupilLoading(false));
  }, [session?.id, session?.role]);

  async function saveStatus(next: InstructorStatus) {
    setStatusMessage("");
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instructorStatus: next }),
    });
    const data = await res.json();
    if (res.ok) {
      setStatus(data.instructorStatus);
      setStatusMessage(
        next === "adi"
          ? "Saved — the site now shows you as an Approved Driving Instructor (ADI)."
          : next === "trainee"
            ? "Saved — the site now shows you as a Trainee Driving Instructor."
            : "Saved — the site now shows lessons as free while you train.",
      );
    } else {
      setStatusMessage(data.error || "Could not save the instructor status.");
    }
  }

  async function savePrices(e: React.FormEvent) {
    e.preventDefault();
    setPricesMessage("");
    const prices: Record<number, number> = {};
    for (const minutes of [60, 90, 120]) {
      const raw = priceInputs[minutes].trim();
      const value = raw === "" ? NaN : Number(raw);
      if (!Number.isInteger(value) || value < 0 || value > 500) {
        setPricesMessage("Prices must be whole pounds between £0 and £500.");
        return;
      }
      prices[minutes] = value;
    }
    setSavingPrices(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prices }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPricesMessage(data.error || "Could not save the lesson prices.");
        return;
      }
      if (data.prices) {
        setPriceInputs({
          60: String(data.prices[60] ?? prices[60]),
          90: String(data.prices[90] ?? prices[90]),
          120: String(data.prices[120] ?? prices[120]),
        });
      }
      setPricesMessage("Lesson prices saved.");
    } catch {
      setPricesMessage("Could not save the lesson prices — please try again.");
    } finally {
      setSavingPrices(false);
    }
  }

  async function saveWelcome(e: React.FormEvent) {
    e.preventDefault();
    setWelcomeStatus("");
    setSavingWelcome(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ welcomeMessage }),
      });
      const data = await res.json();
      if (!res.ok) {
        setWelcomeStatus(data.error || "Could not save the welcome message.");
        return;
      }
      if (typeof data.welcomeMessage === "string") setWelcomeMessage(data.welcomeMessage);
      setWelcomeStatus(
        welcomeMessage.trim()
          ? "Welcome message saved — new pupils will get it in Messages when they sign up."
          : "Welcome message switched off — new pupils won't get one.",
      );
    } catch {
      setWelcomeStatus("Could not save the welcome message — please try again.");
    } finally {
      setSavingWelcome(false);
    }
  }

  async function saveCar(e: React.FormEvent) {
    e.preventDefault(); setCarStatus(""); setSavingCar(true);
    try {
      const res = await fetch("/api/car-details", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ instructorId: session?.id, ...car }) });
      const data = await res.json();
      if (!res.ok) { setCarStatus(data.error || "Could not save car details."); return; }
      if (data.carDetails) setCar(data.carDetails);
      setCarStatus("Car details saved — signed-in pupils now see these for their temporary learner insurance.");
    } catch { setCarStatus("Could not save car details — please try again."); } finally { setSavingCar(false); }
  }

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    setDetailsMessage("");
    if (!session?.id) {
      setDetailsMessage("Please log in as a pupil to update your details.");
      return;
    }
    const res = await fetch("/api/pupil", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pupilId: session.id,
        name: pupilName,
        homeAddress,
        savedAddresses,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setDetailsMessage(data.error || "Could not save your details.");
      return;
    }
    if (data.pupil) {
      setPupilName(data.pupil.name || "");
      setHomeAddress(data.pupil.homeAddress || "");
      setSavedAddresses(data.pupil.savedAddresses || []);
    }
    setDetailsMessage("Your details have been saved.");
  }

  function addSavedAddress() {
    if (!newAddress.trim()) return;
    setSavedAddresses([...savedAddresses, { label: newLabel.trim() || "Saved", address: newAddress.trim() }]);
    setNewLabel("");
    setNewAddress("");
  }

  function removeSavedAddress(index: number) {
    setSavedAddresses(savedAddresses.filter((_, i) => i !== index));
  }

  async function deleteAccount() {
    if (!confirm("Delete your account? This removes your profile and lessons and cannot be undone.")) return;
    const res = await fetch("/api/account", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: session?.id || "" }) });
    const data = await res.json();
    setMessage(res.ok ? "Account deleted (demo). You have been signed out." : (data.error || "Could not delete account."));
    clearSession();
  }

  // Derived block price: 10 hours at 10% off the hourly rate is
  // 9 × the 1-hour price. Shown live as the 1-hour input changes;
  // blank while that input is not a valid whole-£ price.
  const hourlyInput = priceInputs[60].trim() === "" ? NaN : Number(priceInputs[60]);
  const blockPrice =
    Number.isInteger(hourlyInput) && hourlyInput >= 0 && hourlyInput <= 500
      ? 9 * hourlyInput
      : null;

  if (sessionChecked && !session?.id) {
    return (
      <div className="card">
        <h1>Settings</h1>
        <p>Please <Link href="/login">log in</Link> to see your settings.</p>
      </div>
    );
  }

  return (
    <>
    <div className="card">
      <h1>Settings</h1>

      {session?.role === "instructor" && (
        <>
          <h2>Instructor status</h2>
          <p className="muted">
            This is what pupils see on the home page — move it forward as you qualify. Right now, with no trainee licence,
            lessons are free while you train. If you take out a DVSA trainee licence, switch to “Trainee Driving
            Instructor”: the site must describe you that way — never “PDI” or “potential driving instructor” — and must not
            make it seem like you&apos;re fully qualified. The day you pass Part 3, switch to ADI. (Instructor only — in
            production this is restricted to the signed-in instructor.)
          </p>
          {status === null ? (
            <p>Loading current status…</p>
          ) : (
            <p>
              <button type="button" className={status === "free" ? "" : "secondary"} onClick={() => saveStatus("free")}>
                Free lessons while training
              </button>{" "}
              <button type="button" className={status === "trainee" ? "" : "secondary"} onClick={() => saveStatus("trainee")}>
                Trainee Driving Instructor
              </button>{" "}
              <button type="button" className={status === "adi" ? "" : "secondary"} onClick={() => saveStatus("adi")}>
                Approved Driving Instructor (ADI)
              </button>
            </p>
          )}
          {statusMessage && <p>{statusMessage}</p>}

          {status !== null && (
            <>
              <h2>Lesson prices</h2>
              {(
                <form onSubmit={savePrices}>
                  <p className="muted">
                    What pupils pay per lesson. Individual pupils can still have their own price set on their profile.
                    {status === "free" ? " Lessons are free while you train — these prices apply once you switch to trainee or ADI, so you can set them up now without changing your status." : ""}
                  </p>
                  <label>1 hour (£)</label>
                  <input type="number" min={0} max={500} step={1} inputMode="numeric" value={priceInputs[60]} onChange={(e) => setPriceInputs({ ...priceInputs, 60: e.target.value })} />
                  <label>1.5 hours (£)</label>
                  <input type="number" min={0} max={500} step={1} inputMode="numeric" value={priceInputs[90]} onChange={(e) => setPriceInputs({ ...priceInputs, 90: e.target.value })} />
                  <label>2 hours (£)</label>
                  <input type="number" min={0} max={500} step={1} inputMode="numeric" value={priceInputs[120]} onChange={(e) => setPriceInputs({ ...priceInputs, 120: e.target.value })} />
                  <p className="muted">Block of 10 lessons (10 hours) works out at £{blockPrice ?? "—"} — 10% off the hourly rate. The discount is fixed; the block price follows the hourly rate above.</p>
                  <button type="submit" disabled={savingPrices}>Save prices</button>
                  {pricesMessage && <p>{pricesMessage}</p>}
                </form>
              )}
            </>
          )}

          <h2>Welcome message for new pupils</h2>
          <form onSubmit={saveWelcome}>
            <p className="muted">
              Sent automatically through Messages when a new pupil signs up — it appears in their thread from you, and in
              yours, so you can carry on the conversation from there. Write {"{firstName}"} where their first name should
              go. Leave it blank and save to switch it off. Pupils who have already signed up don&apos;t get it.
            </p>
            <label>Message</label>
            <textarea
              rows={12}
              value={welcomeMessage}
              onChange={(e) => setWelcomeMessage(e.target.value)}
              disabled={!welcomeLoaded}
              placeholder={welcomeLoaded ? "Blank = no welcome message" : "Loading…"}
            />
            <button type="submit" disabled={savingWelcome || !welcomeLoaded}>Save welcome message</button>
            {welcomeStatus && <p>{welcomeStatus}</p>}
          </form>

          <h2>Tuition car details (for pupil insurance)</h2>
          <form onSubmit={saveCar}>
            <p className="muted">Shown only to signed-in pupils (Book page and Dashboard) so they can arrange temporary learner insurance — the registration is not on the public site. Keep modifications complete and honest: many temporary learner insurers exclude modified cars, and pupils are warned to check before buying.</p>
            <label>Make and model</label>
            <input value={car.makeModel} onChange={(e) => setCar({ ...car, makeModel: e.target.value })} disabled={!carLoaded} placeholder={carLoaded ? "e.g. VW Golf GTI" : "Loading…"} />
            <label>Colour</label>
            <input value={car.colour} onChange={(e) => setCar({ ...car, colour: e.target.value })} disabled={!carLoaded} />
            <label>Year</label>
            <input value={car.year} onChange={(e) => setCar({ ...car, year: e.target.value })} disabled={!carLoaded} inputMode="numeric" />
            <label>Transmission</label>
            <input value={car.transmission} onChange={(e) => setCar({ ...car, transmission: e.target.value })} disabled={!carLoaded} placeholder="Manual or Automatic" />
            <label>Registration</label>
            <input value={car.registration} onChange={(e) => setCar({ ...car, registration: e.target.value.toUpperCase() })} disabled={!carLoaded} />
            <label>Modifications</label>
            <textarea rows={3} value={car.modifications} onChange={(e) => setCar({ ...car, modifications: e.target.value })} disabled={!carLoaded} placeholder="List every modification, or say none" />
            <label>Supervising driver</label>
            <textarea rows={2} value={car.supervisor} onChange={(e) => setCar({ ...car, supervisor: e.target.value })} disabled={!carLoaded} />
            <button type="submit" disabled={savingCar || !carLoaded}>Save car details</button>
            {carStatus && <p>{carStatus}</p>}
          </form>
        </>
      )}

      {session?.role === "pupil" && (
        <>
          <h2>My details</h2>
          {pupilLoading ? (
            <p>Loading your details…</p>
          ) : (
            <form onSubmit={saveDetails}>
              <label>Full name</label>
              <input value={pupilName} onChange={(e) => setPupilName(e.target.value)} required />
              <label>Home address</label>
              <AddressInput value={homeAddress} onChange={setHomeAddress} required />
              <label>Saved addresses</label>
              {savedAddresses.length === 0 && (
                <p className="muted">No saved addresses yet — add one below and it will be offered as a pickup or drop-off when you book.</p>
              )}
              {savedAddresses.map((a, i) => (
                <p key={`${a.label}-${a.address}-${i}`}>
                  <strong>{a.label}:</strong> {a.address}{" "}
                  <button type="button" className="secondary" onClick={() => removeSavedAddress(i)}>Remove</button>
                </p>
              ))}
              <p>
                <label>Label <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="e.g. College" /></label>{" "}
                <label>Address <AddressInput value={newAddress} onChange={setNewAddress} placeholder="Start typing and pick from the list" /></label>{" "}
                <button type="button" className="secondary" onClick={addSavedAddress} disabled={!newAddress.trim()}>Add address</button>
              </p>
              <p className="muted">Press “Save details” to save any changes, including added or removed addresses.</p>
              <button type="submit">Save details</button>
              {detailsMessage && <p>{detailsMessage}</p>}
            </form>
          )}
          <p><Link href="/licence">Licence and tests</Link> — update your theory test pass date and practical test date.</p>
        </>
      )}

      </div>
      {session?.role === "pupil" && (
        <>
          <NotificationsButton />
          <SlotAlertsToggle />
        </>
      )}
      <PasskeySettings />
      <div className="card">
      <h2>Delete account</h2>
      <p className="muted">Pupils and instructors can both delete their own accounts here. In production, deletion also removes the user from the database, cancels future lessons, and notifies the other party.</p>
      <button type="button" className="danger" onClick={deleteAccount}>Delete my account</button>
      {message && <p>{message}</p>}
    </div>
  </>
  );
}
