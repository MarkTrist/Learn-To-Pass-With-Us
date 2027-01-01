"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../../../lib/client-session";
import AddressInput from "../../../components/AddressInput";
import ProgressClient, {
  type ProgressSectionView,
} from "../../../components/ProgressClient";
import type { PupilStats } from "../../../lib/pupil-stats";

interface PupilRecord {
  id: string;
  name: string;
  email: string;
  homeAddress?: string | null;
  mobile?: string | null;
  invitePending?: boolean;
  theoryPassDate?: string;
  theoryExpiryDate?: string | null;
  theoryExpired?: boolean;
  daysUntilTheoryExpiry?: number | null;
  drivingTestDateTime?: string;
  licenceCheckedAt?: string | null;
  licenceCheckedBy?: string;
  visionCheckedAt?: string | null;
  visionCheckedBy?: string;
  createdAt: string;
  archivedAt?: string | null;
}

interface HoursEntry {
  id: string;
  minutes: number;
  amountGbp: number;
  kind: string;
  note?: string | null;
  createdAt: string;
}

interface HoursData {
  balanceMinutes: number;
  stats: PupilStats;
  instructorStatus: string;
  hourlyRateGbp: number;
  blockMinutes: number;
  blockPriceGbp: number;
  entries: HoursEntry[];
}

const DURATIONS = [60, 90, 120] as const;

function durationLabel(minutes: number): string {
  return minutes === 60 ? "1 hour" : minutes === 90 ? "1.5 hours" : "2 hours";
}

/** "7 hours", "7.5 hours", "1 hour" — as on the pupils list. */
function formatHours(minutes: number): string {
  const hours = minutes / 60;
  const shown = Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
  return `${shown} hour${hours === 1 ? "" : "s"}`;
}

/** "7h 30m", "7 hours", "30 minutes" — for balances and ledger entries. */
function formatBalance(minutes: number): string {
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h === 0) return `${m} minute${m === 1 ? "" : "s"}`;
  if (m === 0) return `${h} hour${h === 1 ? "" : "s"}`;
  return `${h}h ${m}m`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

function formatTestDateTime(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("en-GB", {
    day: "numeric", month: "long", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false,
  });
}

function entryKindLabel(kind: string): string {
  switch (kind) {
    case "block-purchase": return "Block bought";
    case "free-block": return "Free block added";
    case "lesson": return "Lesson booked";
    case "refund": return "Hours refunded";
    case "manual": return "Added by instructor";
    default: return kind;
  }
}

/**
 * Pupil profile — instructor only. Everything about one pupil in
 * one place: their totals, progress (tap a dot to update a level),
 * licence and eyesight checks with the DVLA check-code link,
 * their individual pricing, and their block hours (with a way to
 * add hours by hand, e.g. for a block paid in cash).
 */
export default function PupilProfilePage() {
  const params = useParams();
  const id = typeof params.id === "string" ? params.id : "";

  const [session, setSession] = useState<ClientSession | null>(null);
  const [pupil, setPupil] = useState<PupilRecord | null>(null);
  const [sections, setSections] = useState<ProgressSectionView[]>([]);
  const [progressError, setProgressError] = useState(false);
  const [standard, setStandard] = useState<Record<string, number>>({});
  const [customPrices, setCustomPrices] = useState<Record<string, number>>({});
  const [priceInputs, setPriceInputs] = useState<Record<number, string>>({ 60: "", 90: "", 120: "" });
  const [pricingError, setPricingError] = useState(false);
  const [pricingMessage, setPricingMessage] = useState("");
  const [hours, setHours] = useState<HoursData | null>(null);
  const [hoursError, setHoursError] = useState(false);
  const [hoursMessage, setHoursMessage] = useState("");
  const [addHours, setAddHours] = useState("");
  const [addNote, setAddNote] = useState("");
  const [addingHours, setAddingHours] = useState(false);
  const [checkMessage, setCheckMessage] = useState("");
  const [inviteMessage, setInviteMessage] = useState("");
  const [inviteCopyText, setInviteCopyText] = useState("");
  const [inviteCopied, setInviteCopied] = useState(false);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editMobile, setEditMobile] = useState("");
  const [editAddress, setEditAddress] = useState("");
  const [detailsMessage, setDetailsMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  // The signed-in user can change without a reload — e.g.
  // SessionSync replacing a stale record after a Google sign-in —
  // so re-read the session whenever it changes.
  useEffect(() => {
    setSession(readSession());
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  const loadHours = useCallback(async () => {
    try {
      const res = await fetch(`/api/hours?pupilId=${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error("Could not load hours.");
      setHours(await res.json());
      setHoursError(false);
    } catch {
      setHoursError(true);
    }
  }, [id]);

  useEffect(() => {
    if (session?.role !== "instructor" || !id) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError(false);
      const [pupilRes, progressRes, pricingRes] = await Promise.allSettled([
        fetch(`/api/pupil?pupilId=${encodeURIComponent(id)}`),
        fetch(`/api/progress?pupilId=${encodeURIComponent(id)}`),
        fetch(`/api/pricing?pupilId=${encodeURIComponent(id)}`),
      ]);
      if (cancelled) return;

      // The pupil record is the one thing the page cannot do without.
      let pupilLoaded = false;
      if (pupilRes.status === "fulfilled" && pupilRes.value.ok) {
        const data = await pupilRes.value.json().catch(() => ({}));
        if (data.pupil) {
          setPupil(data.pupil);
          setEditName(data.pupil.name || "");
          setEditEmail(data.pupil.email || "");
          setEditMobile(data.pupil.mobile || "");
          setEditAddress(data.pupil.homeAddress || "");
          pupilLoaded = true;
        }
      }
      if (!pupilLoaded) setLoadError(true);

      if (progressRes.status === "fulfilled" && progressRes.value.ok) {
        const data = await progressRes.value.json().catch(() => ({}));
        if (data.sections) {
          setSections(data.sections);
          setProgressError(false);
        } else {
          setProgressError(true);
        }
      } else {
        setProgressError(true);
      }

      if (pricingRes.status === "fulfilled" && pricingRes.value.ok) {
        const data = await pricingRes.value.json().catch(() => ({}));
        const row = (data.pupils || []).find((p: { id: string }) => p.id === id) || (data.pupils || [])[0];
        setStandard(data.standard || {});
        const custom: Record<string, number> = row?.customPrices || {};
        setCustomPrices(custom);
        setPriceInputs({
          60: custom["60"] !== undefined ? String(custom["60"]) : "",
          90: custom["90"] !== undefined ? String(custom["90"]) : "",
          120: custom["120"] !== undefined ? String(custom["120"]) : "",
        });
        setPricingError(false);
      } else {
        setPricingError(true);
      }

      await loadHours();
      if (!cancelled) setLoading(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [session?.role, id, loadHours]);

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    setDetailsMessage("");
    const res = await fetch("/api/pupil", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pupilId: id, name: editName.trim() || "New pupil",
        email: editEmail.trim(), mobile: editMobile.trim(),
        homeAddress: editAddress.trim(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setDetailsMessage(data.error || "Could not save those details."); return; }
    if (data.pupil) setPupil(data.pupil);
    setDetailsMessage("Details saved.");
  }

  async function resendInvite() {
    setInviteMessage("");
    setInviteCopyText("");
    setInviteCopied(false);
    const res = await fetch("/api/pupils/invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instructorId: session?.id, pupilId: id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setInviteMessage(data.error || "Could not resend the invite.");
      return;
    }
    setInviteCopyText(data.copyText || "");
    setInviteMessage(
      data.emailSent
        ? "New invite email sent — the old link no longer works."
        : data.emailSkipped
          ? "New invite link made — no email on record, so send the text below yourself. The old link no longer works."
          : "New invite link made, but the email could not be sent — send the text below yourself. The old link no longer works.",
    );
  }

  async function saveCheck(field: "licenceChecked" | "visionChecked", checked: boolean) {
    setCheckMessage("");
    const res = await fetch("/api/pupil", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pupilId: id, [field]: checked, checkedBy: session?.name || "Mark" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setCheckMessage(data.error || "Could not save."); return; }
    if (data.pupil) setPupil(data.pupil);
    setCheckMessage(checked ? "Checked — recorded." : "Check removed.");
  }

  async function savePrice(duration: number) {
    const raw = priceInputs[duration].trim();
    const current = customPrices[String(duration)];
    const price = raw === "" ? null : Number(raw);
    // Nothing changed — don't save (blur fires on every tab through).
    if ((price === null && current === undefined) || price === current) return;
    if (price !== null && (Number.isNaN(price) || price < 0)) {
      setPricingMessage("Enter a price in £, or leave it blank for the standard price.");
      setPriceInputs((cur) => ({ ...cur, [duration]: current !== undefined ? String(current) : "" }));
      return;
    }
    setPricingMessage("");
    const res = await fetch("/api/pricing", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pupilId: id, durationMinutes: duration, priceGbp: price }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setPricingMessage(data.error || "Could not save that price.");
      setPriceInputs((cur) => ({ ...cur, [duration]: current !== undefined ? String(current) : "" }));
      return;
    }
    setCustomPrices((cur) => {
      const next = { ...cur };
      if (price === null) delete next[String(duration)];
      else next[String(duration)] = price;
      return next;
    });
    setPricingMessage(
      price === null
        ? `${durationLabel(duration)} back to the standard price.`
        : `Price saved — ${pupil?.name || "this pupil"} will pay £${price} for ${durationLabel(duration)} once lessons are charged for.`,
    );
  }

  async function submitAddHours(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(addHours);
    if (!addHours.trim() || Number.isNaN(value) || value <= 0) {
      setHoursMessage("Enter how many hours to add, e.g. 10 or 1.5.");
      return;
    }
    setAddingHours(true);
    setHoursMessage("");
    try {
      const res = await fetch("/api/hours", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pupilId: id, minutes: Math.round(value * 60), note: addNote.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setHoursMessage(data.error || "Could not add those hours.");
        return;
      }
      setAddHours("");
      setAddNote("");
      await loadHours();
      setHoursMessage(`Hours added — they are on ${pupil?.name || "the pupil"}'s hours still to take.`);
    } catch {
      setHoursMessage("Could not add those hours — please try again.");
    } finally {
      setAddingHours(false);
    }
  }

  if (session?.role !== "instructor") {
    return (
      <div>
        <h1>Pupil profile</h1>
        <p className="card">This page is for the instructor.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div>
        <h1>Pupil profile</h1>
        <p className="card">Loading pupil…</p>
      </div>
    );
  }

  if (loadError || !pupil) {
    return (
      <div>
        <h1>Pupil profile</h1>
        <p className="card">
          This pupil could not be loaded — they may have been deleted, or the database is not
          reachable. <Link href="/pupils">Back to all pupils</Link>
        </p>
      </div>
    );
  }

  const stats = hours?.stats;
  const recentEntries = hours
    ? [...hours.entries]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 12)
    : [];

  return (
    <div>
      <div className="card">
        <h1>{pupil.name}</h1>
        <p>
          {pupil.email}
          {pupil.mobile ? ` · ${pupil.mobile}` : ""}
          {pupil.homeAddress ? ` · ${pupil.homeAddress}` : ""}
        </p>
        {pupil.invitePending && (
          <div>
            <p className="muted">
              You added {pupil.name} by hand and they have not set a password yet. You can
              still book lessons for them. If their invite link has expired, send a fresh one:
            </p>
            <p>
              <button type="button" className="secondary" onClick={resendInvite}>
                Resend invite
              </button>
            </p>
            {inviteMessage && <p>{inviteMessage}</p>}
            {inviteCopyText && (
              <div>
                <textarea readOnly rows={4} style={{ width: "100%" }} value={inviteCopyText} onFocus={(e) => e.target.select()} />
                <p>
                  <button
                    type="button" className="secondary"
                    onClick={async () => {
                      try { await navigator.clipboard.writeText(inviteCopyText); setInviteCopied(true); }
                      catch { setInviteCopied(false); }
                    }}
                  >
                    {inviteCopied ? "Copied ✓" : "Copy text"}
                  </button>
                </p>
              </div>
            )}
          </div>
        )}
        <p className="muted">
          Signed up {formatDate(pupil.createdAt)}
          {pupil.archivedAt ? ` · Archived ${formatDate(pupil.archivedAt)}` : ""}
        </p>
        {stats && (
          <p>
            Hours booked: {formatHours(stats.bookedMinutes)} · Hours done:{" "}
            {formatHours(stats.doneMinutes)} · Hours still to take:{" "}
            {formatHours(stats.hoursStillToTakeMinutes)} · Cost coming up: £
            {stats.upcomingCostGbp} · Total paid: £{stats.paidTotalGbp}
          </p>
        )}
        <p>
          <Link href="/pupils">← All pupils</Link> · <Link href="/messages">Messages</Link>
        </p>
      </div>

      <div className="card">
        <h2>Details</h2>
        <p className="muted">Fill in anything you did not know when you added them — surname, email, mobile, home address. All optional.</p>
        <form onSubmit={saveDetails}>
          <p>
            <label>Name <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} autoComplete="off" /></label>{" "}
            <label>Email <input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} autoComplete="off" /></label>{" "}
            <label>Mobile <input type="tel" value={editMobile} onChange={(e) => setEditMobile(e.target.value)} autoComplete="off" /></label>
          </p>
          <p>
            <label>Home address <AddressInput value={editAddress} onChange={setEditAddress} placeholder="Full home address" /></label>
          </p>
          <p><button type="submit">Save details</button></p>
          {detailsMessage && <p>{detailsMessage}</p>}
        </form>
      </div>

      <ProgressClient
        pupilId={id}
        instructorId={session.id}
        pupilName={pupil.name}
        sections={sections}
        loadError={progressError}
      />

      <div className="card">
        <h2>Licence and checks</h2>
        <p>
          Theory test pass date:{" "}
          {pupil.theoryPassDate ? <strong>{formatDate(pupil.theoryPassDate)}</strong> : "not added yet"}
        </p>
        {pupil.theoryExpiryDate && (
          <p>
            Theory pass expires: <strong>{formatDate(pupil.theoryExpiryDate)}</strong>{" "}
            {pupil.theoryExpired
              ? <span style={{ color: "#b00020" }}>— expired, they will need to retake their theory before their practical test.</span>
              : <span className="muted">({pupil.daysUntilTheoryExpiry} days left)</span>}
          </p>
        )}
        {pupil.drivingTestDateTime && (
          <p>Practical test booked: <strong>{formatTestDateTime(pupil.drivingTestDateTime)}</strong></p>
        )}
        <p>
          <label>
            <input
              type="checkbox" checked={!!pupil.licenceCheckedAt}
              onChange={(e) => saveCheck("licenceChecked", e.target.checked)}
            />{" "}
            I have physically checked this pupil&apos;s licence details
          </label>
          {pupil.licenceCheckedAt
            ? <span className="muted"> — checked by {pupil.licenceCheckedBy} on {new Date(pupil.licenceCheckedAt).toLocaleDateString("en-GB")}</span>
            : <span className="muted"> — not yet checked</span>}
        </p>
        <p>
          <label>
            <input
              type="checkbox" checked={!!pupil.visionCheckedAt}
              onChange={(e) => saveCheck("visionChecked", e.target.checked)}
            />{" "}
            I have physically checked this pupil&apos;s vision (can read a number plate at 20 metres)
          </label>
          {pupil.visionCheckedAt
            ? <span className="muted"> — checked by {pupil.visionCheckedBy} on {new Date(pupil.visionCheckedAt).toLocaleDateString("en-GB")}</span>
            : <span className="muted"> — not yet checked</span>}
        </p>
        {checkMessage && <p>{checkMessage}</p>}
        <h3>DVLA check code</h3>
        <p>
          Ask {pupil.name} for a DVLA check code (valid 21 days), then check their licence
          details here:{" "}
          <a href="https://www.gov.uk/view-driving-licence" target="_blank" rel="noreferrer">
            Check a DVLA check code — gov.uk/view-driving-licence
          </a>
        </p>
      </div>

      <div className="card">
        <h2>Pricing for {pupil.name}</h2>
        {pricingError ? (
          <p className="muted">Pricing could not be loaded right now — please try again in a moment.</p>
        ) : (
          <>
            <p className="muted">
              Standard prices: 1 hour £{standard["60"]} · 1.5 hours £{standard["90"]} · 2 hours £
              {standard["120"]}. Set a different price for {pupil.name} below — leave a box blank
              to use the standard price. Prices apply once lessons are charged for; while lessons
              are free, everyone pays £0.
            </p>
            {DURATIONS.map((dur) => (
              <p key={dur}>
                <label>
                  {durationLabel(dur)} (£{standard[String(dur)]} standard): £{" "}
                  <input
                    type="number" min="0" step="1" style={{ width: 90 }}
                    value={priceInputs[dur]}
                    placeholder={standard[String(dur)] !== undefined ? String(standard[String(dur)]) : ""}
                    onChange={(e) => setPriceInputs((cur) => ({ ...cur, [dur]: e.target.value }))}
                    onBlur={() => savePrice(dur)}
                  />{" "}
                  <span className="muted">Leave blank for standard</span>
                </label>
              </p>
            ))}
            {pricingMessage && <p>{pricingMessage}</p>}
          </>
        )}
      </div>

      <div className="card">
        <h2>Hours</h2>
        {hoursError || !hours ? (
          <p className="muted">Hours could not be loaded right now — please try again in a moment.</p>
        ) : (
          <>
            <p>
              Hours still to take: <strong>{formatBalance(hours.balanceMinutes)}</strong>
              {hours.balanceMinutes === 0 && (
                <span className="muted"> — {pupil.name} has no block of lessons at the moment.</span>
              )}
            </p>
            {hours.blockPriceGbp > 0 && (
              <p className="muted">
                {hours.instructorStatus === "free"
                  ? <>A block of 10 lessons is free while you train — {pupil.name} adds it from My Hours, and can add another once the hours are used up. Once you charge, a block bought by card is {formatHours(hours.blockMinutes)} for £{hours.blockPriceGbp} — 10% off the £{hours.hourlyRateGbp} hourly rate.</>
                  : <>A block bought by card is {formatHours(hours.blockMinutes)} for £{hours.blockPriceGbp} — 10% off the £{hours.hourlyRateGbp} hourly rate.</>}
              </p>
            )}
            {recentEntries.length > 0 ? (
              <>
                <h3>Recent hours activity</h3>
                {recentEntries.map((entry) => (
                  <p key={entry.id}>
                    {formatDate(entry.createdAt)} · {entryKindLabel(entry.kind)} ·{" "}
                    {entry.minutes >= 0 ? "+" : "−"}{formatBalance(entry.minutes)}
                    {entry.amountGbp > 0 ? ` · £${entry.amountGbp}` : ""}
                    {entry.note ? <span className="muted"> — {entry.note}</span> : null}
                  </p>
                ))}
              </>
            ) : (
              <p className="muted">No hours activity yet.</p>
            )}
            <h3>Add hours</h3>
            <p className="muted">
              For a block paid in cash, or goodwill hours — adds straight to their hours still
              to take.
            </p>
            <form onSubmit={submitAddHours}>
              <p>
                <label>
                  Hours{" "}
                  <input
                    type="number" min="0.5" step="0.5" style={{ width: 90 }}
                    value={addHours}
                    onChange={(e) => setAddHours(e.target.value)}
                    placeholder="10"
                  />
                </label>{" "}
                <label>
                  Note (optional){" "}
                  <input
                    type="text"
                    value={addNote}
                    onChange={(e) => setAddNote(e.target.value)}
                    placeholder="e.g. Block paid in cash"
                  />
                </label>{" "}
                <button type="submit" disabled={addingHours}>Add hours</button>
              </p>
            </form>
            {hoursMessage && <p>{hoursMessage}</p>}
          </>
        )}
      </div>
    </div>
  );
}
