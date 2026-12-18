"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import JunctionMap from "../../components/JunctionMap";
import {
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../../lib/client-session";

export const dynamic = "force-dynamic";

/**
 * Routes — Mark's RouteReady practice loops, built into the site
 * (Dec 2026) instead of a separate Lovable app, so pupils use the
 * same log-in as booking. Explore routes with search + difficulty
 * filter, open one on a map, save tricky junctions ("My
 * junctions"), and read the practice guide.
 *
 * Honest labelling throughout: these are practice loops around
 * the Chichester test area, not official DVSA test routes —
 * examiners vary their routes.
 *
 * The instructor adds, amends and deletes routes on this page,
 * where the task happens. Pupils add, amend, delete and mark
 * their own junctions mastered / to practise.
 */

type Route = {
  id: string;
  name: string;
  difficulty: string;
  area: string;
  durationLabel: string;
  distanceLabel: string;
  skills: string;
  notes: string;
  startPoint: string;
};

type Junction = {
  id: string;
  name: string;
  notes: string;
  status: "to_practise" | "mastered";
  lat: number | null;
  lng: number | null;
  junctionType: string;
};

const JUNCTION_TYPES = [
  "Roundabout",
  "Crossroads",
  "T-junction",
  "Traffic lights",
  "One-way system",
  "Other",
];

const DIFFICULTIES = ["All routes", "Easy", "Moderate", "Challenging"];

// Area groups (Dec 2026): 15 route cards made the page very long,
// so routes sit under a handful of area cards. Tap an area to open
// its routes (e.g. Chichester -> east, Fishbourne, Lavant).
// Matching is by keywords in area/name so new routes Mark adds land
// in a sensible group; anything unmatched goes to "More areas".
const AREA_GROUPS: { id: string; title: string; blurb: string; match: string[] }[] = [
  { id: "chichester", title: "Chichester", blurb: "East, Fishbourne & west, Lavant & north", match: ["chichester", "fishbourne", "lavant"] },
  { id: "tangmere-a27", title: "Tangmere & A27", blurb: "Test centre area and the slip roads", match: ["tangmere", "a27", "a285", "nyton", "britten"] },
  { id: "bognor", title: "Bognor & villages", blurb: "Bognor, Barnham, Yapton, Walberton, Fontwell", match: ["bognor", "barnham", "yapton", "walberton", "fontwell"] },
  { id: "coast", title: "Coast — Selsey & Witterings", blurb: "Selsey, the Witterings, Bosham & Emsworth", match: ["selsey", "wittering", "bosham", "emsworth"] },
  { id: "arundel-north", title: "Arundel & north", blurb: "Arundel hill starts and the A286", match: ["arundel", "a286", "midhurst"] },
];

function groupFor(route: Route): string {
  const hay = `${route.area} ${route.name}`.toLowerCase();
  // Tangmere/A27 keywords win over generic Chichester mentions.
  for (const g of [...AREA_GROUPS].sort((a, b) => (a.id === "chichester" ? 1 : 0) - (b.id === "chichester" ? 1 : 0))) {
    if (g.match.some((m) => hay.includes(m))) return g.id;
  }
  return "more";
}
const EMPTY_ROUTE = {
  name: "",
  difficulty: "Easy",
  area: "",
  durationLabel: "",
  distanceLabel: "",
  skills: "",
  notes: "",
  startPoint: "",
};

export default function RoutesPage() {
  const [session, setSession] = useState<ClientSession | null>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [junctions, setJunctions] = useState<Junction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [difficulty, setDifficulty] = useState("All routes");
  const [selectedId, setSelectedId] = useState("");
  const [openGroups, setOpenGroups] = useState<string[]>(["chichester"]);
  const [message, setMessage] = useState("");

  // Instructor route form (add + amend share it).
  const [routeForm, setRouteForm] = useState<typeof EMPTY_ROUTE | null>(null);
  const [editingRouteId, setEditingRouteId] = useState("");
  const [savingRoute, setSavingRoute] = useState(false);

  // Pupil junctions.
  const [junctionFilter, setJunctionFilter] = useState("All");
  const [junctionForm, setJunctionForm] = useState({
    name: "",
    notes: "",
    junctionType: "Roundabout",
    lat: null as number | null,
    lng: null as number | null,
  });
  const [selectedJunctionId, setSelectedJunctionId] = useState("");
  const [mapAvailable, setMapAvailable] = useState(true);
  const [editingJunctionId, setEditingJunctionId] = useState("");
  const [savingJunction, setSavingJunction] = useState(false);

  useEffect(() => {
    setSession(readSession());
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  const isInstructor = session?.role === "instructor";
  const isPupil = session?.role === "pupil";

  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      const qs = isPupil && session?.id ? `?pupilId=${encodeURIComponent(session.id)}` : "";
      const r = await fetch(`/api/routes${qs}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Routes could not be loaded.");
      setRoutes(d.routes || []);
      setJunctions(d.junctions || []);
      if ((d.routes || []).length > 0) {
        setSelectedId((prev) =>
          (d.routes as Route[]).some((x) => x.id === prev) ? prev : d.routes[0].id,
        );
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Routes could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (session) load();
    else setLoading(false);
    // Reload when the signed-in user changes (junctions are per pupil).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id, session?.role]);

  const visibleRoutes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return routes.filter((r) => {
      if (difficulty !== "All routes" && r.difficulty !== difficulty) return false;
      if (!q) return true;
      return [r.name, r.area, r.skills, r.notes]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [routes, search, difficulty]);

  const filtering = Boolean(search.trim()) || difficulty !== "All routes";
  const grouped = useMemo(() => {
    const groups = AREA_GROUPS.map((g) => ({
      ...g,
      routes: visibleRoutes.filter((r) => groupFor(r) === g.id),
      total: routes.filter((r) => groupFor(r) === g.id).length,
    }));
    const more = visibleRoutes.filter((r) => groupFor(r) === "more");
    if (more.length) groups.push({ id: "more", title: "More areas", blurb: "Other practice loops", match: [], routes: more, total: more.length });
    return groups.filter((g) => g.total > 0);
  }, [visibleRoutes, routes]);

  const selected = routes.find((r) => r.id === selectedId) || visibleRoutes[0];
  const mapQuery = selected ? selected.startPoint || selected.area || selected.name : "";

  const junctionCounts = {
    all: junctions.length,
    toPractise: junctions.filter((j) => j.status === "to_practise").length,
    mastered: junctions.filter((j) => j.status === "mastered").length,
  };
  const visibleJunctions = junctions.filter((j) => {
    if (junctionFilter === "To practise") return j.status === "to_practise";
    if (junctionFilter === "Mastered") return j.status === "mastered";
    return true;
  });

  async function saveRoute() {
    if (!routeForm) return;
    setSavingRoute(true);
    setMessage("");
    try {
      const r = await fetch("/api/routes", {
        method: editingRouteId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instructorId: session?.id,
          id: editingRouteId || undefined,
          ...routeForm,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Route could not be saved.");
      setMessage(editingRouteId ? "Route amended." : "Route added.");
      setRouteForm(null);
      setEditingRouteId("");
      await load();
      if (d.route?.id) setSelectedId(d.route.id);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Route could not be saved.");
    } finally {
      setSavingRoute(false);
    }
  }

  async function deleteRoute(route: Route) {
    if (!window.confirm(`Delete the route "${route.name}"? Pupils will no longer see it.`)) return;
    setMessage("");
    try {
      const r = await fetch("/api/routes", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructorId: session?.id, id: route.id }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Route could not be deleted.");
      setMessage("Route deleted.");
      if (editingRouteId === route.id) {
        setRouteForm(null);
        setEditingRouteId("");
      }
      await load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Route could not be deleted.");
    }
  }

  async function saveJunction() {
    setSavingJunction(true);
    setMessage("");
    try {
      const r = await fetch("/api/junctions", {
        method: editingJunctionId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pupilId: session?.id,
          id: editingJunctionId || undefined,
          ...junctionForm,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Junction could not be saved.");
      setMessage(editingJunctionId ? "Junction amended." : "Junction saved — one to practise.");
      setJunctionForm({ name: "", notes: "", junctionType: "Roundabout", lat: null, lng: null });
      setEditingJunctionId("");
      await load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Junction could not be saved.");
    } finally {
      setSavingJunction(false);
    }
  }

  async function setJunctionStatus(junction: Junction, status: Junction["status"]) {
    setMessage("");
    try {
      const r = await fetch("/api/junctions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pupilId: session?.id, id: junction.id, status }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Junction could not be updated.");
      setMessage(
        status === "mastered"
          ? `"${junction.name}" marked as mastered. Well done!`
          : `"${junction.name}" moved back to practise.`,
      );
      await load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Junction could not be updated.");
    }
  }

  async function deleteJunction(junction: Junction) {
    if (!window.confirm(`Delete "${junction.name}" from your junctions?`)) return;
    setMessage("");
    try {
      const r = await fetch("/api/junctions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pupilId: session?.id, id: junction.id }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Junction could not be deleted.");
      setMessage("Junction deleted.");
      if (editingJunctionId === junction.id) {
        setJunctionForm({ name: "", notes: "", junctionType: "Roundabout", lat: null, lng: null });
        setEditingJunctionId("");
      }
      await load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Junction could not be deleted.");
    }
  }

  if (!session) {
    return (
      <div>
        <h1>Routes</h1>
        <p className="card">
          Please <Link href="/login">log in</Link> to see practice routes around
          Chichester and save your own tricky junctions. New here?{" "}
          <Link href="/pupil/signup">Sign up as a pupil</Link> first.
        </p>
      </div>
    );
  }

  return (
    <div>
      <h1>Know the roads. Own your test.</h1>
      <p className="muted">
        Practice loops around the Chichester test area.{" "}
        <strong>Practice loops, not official test routes</strong> — examiners
        vary their routes, so use these to build the skills, not to memorise
        a route.
      </p>
      <div className="grid">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{routes.length}</h3>
          <p className="muted">Local practice {routes.length === 1 ? "route" : "routes"}</p>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{junctionCounts.toPractise}</h3>
          <p className="muted">{junctionCounts.toPractise === 1 ? "Junction" : "Junctions"} to practise</p>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{junctionCounts.mastered}</h3>
          <p className="muted">{junctionCounts.mastered === 1 ? "Junction" : "Junctions"} mastered</p>
        </div>
      </div>
      {message && <p className="card" role="status">{message}</p>}
      {loadError && <p className="card">{loadError}</p>}

      <h2>Explore routes</h2>
      <div className="card">
        <label>
          Search
          <input
            type="search"
            placeholder="Search routes or skills… e.g. roundabouts"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <label>
          Difficulty
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </label>
        <p className="muted">
          {visibleRoutes.length} {visibleRoutes.length === 1 ? "route" : "routes"} showing
          {routes.length !== visibleRoutes.length ? ` of ${routes.length}` : ""}.
        </p>
        {(search || difficulty !== "All routes") && (
          <p>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setSearch("");
                setDifficulty("All routes");
              }}
            >
              Clear filters
            </button>
          </p>
        )}
        {isInstructor && !routeForm && (
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setEditingRouteId("");
              setRouteForm({ ...EMPTY_ROUTE });
            }}
          >
            Add route
          </button>
        )}
      </div>

      {isInstructor && routeForm && (
        <div className="card">
          <h3>{editingRouteId ? "Amend route" : "Add route"}</h3>
          <label>
            Route name
            <input
              value={routeForm.name}
              onChange={(e) => setRouteForm({ ...routeForm, name: e.target.value })}
              placeholder="e.g. Chichester east loop"
            />
          </label>
          <label>
            Difficulty
            <select
              value={routeForm.difficulty}
              onChange={(e) => setRouteForm({ ...routeForm, difficulty: e.target.value })}
            >
              <option>Easy</option>
              <option>Moderate</option>
              <option>Challenging</option>
            </select>
          </label>
          <label>
            Area
            <input
              value={routeForm.area}
              onChange={(e) => setRouteForm({ ...routeForm, area: e.target.value })}
              placeholder="e.g. Fishbourne & west Chichester"
            />
          </label>
          <label>
            Rough time
            <input
              value={routeForm.durationLabel}
              onChange={(e) => setRouteForm({ ...routeForm, durationLabel: e.target.value })}
              placeholder="e.g. 20–30 min"
            />
          </label>
          <label>
            Rough distance
            <input
              value={routeForm.distanceLabel}
              onChange={(e) => setRouteForm({ ...routeForm, distanceLabel: e.target.value })}
              placeholder="e.g. ~4.4 miles"
            />
          </label>
          <label>
            Skills it practises
            <input
              value={routeForm.skills}
              onChange={(e) => setRouteForm({ ...routeForm, skills: e.target.value })}
              placeholder="e.g. Roundabouts"
            />
          </label>
          <label>
            Start point (for the map)
            <input
              value={routeForm.startPoint}
              onChange={(e) => setRouteForm({ ...routeForm, startPoint: e.target.value })}
              placeholder="e.g. Lavant, Chichester"
            />
          </label>
          <label>
            Notes for pupils
            <textarea
              rows={4}
              value={routeForm.notes}
              onChange={(e) => setRouteForm({ ...routeForm, notes: e.target.value })}
              placeholder="What to look out for on this loop…"
            />
          </label>
          <p>
            <button type="button" onClick={saveRoute} disabled={savingRoute}>
              {savingRoute ? "Saving…" : editingRouteId ? "Save amended route" : "Add this route"}
            </button>{" "}
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setRouteForm(null);
                setEditingRouteId("");
              }}
            >
              Cancel
            </button>
          </p>
        </div>
      )}

      {loading ? (
        <p className="card">Loading routes…</p>
      ) : visibleRoutes.length === 0 ? (
        <p className="card">
          No routes match that search. Try a different skill, or clear your
          filters above.
        </p>
      ) : (
        <div>
          <p className="muted">Tap an area to see its routes.</p>
          {grouped.map((group) => {
            const open = filtering ? group.routes.length > 0 : openGroups.includes(group.id);
            return (
              <div key={group.id} className="card" style={{ padding: "0.75rem 1rem" }}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() =>
                    setOpenGroups((prev) =>
                      prev.includes(group.id) ? prev.filter((x) => x !== group.id) : [...prev, group.id],
                    )
                  }
                  style={{ width: "100%", textAlign: "left", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem" }}
                >
                  <span>
                    <strong>{group.title}</strong>
                    <span className="muted"> — {group.blurb}</span>
                  </span>
                  <span>
                    {filtering ? `${group.routes.length} of ${group.total}` : group.total}{" "}
                    {group.total === 1 ? "route" : "routes"} {open ? "▾" : "▸"}
                  </span>
                </button>
                {open && group.routes.length === 0 && (
                  <p className="muted">No routes here match your filters.</p>
                )}
                {open && (
                  <div className="grid" style={{ marginTop: "0.75rem" }}>
                    {group.routes.map((route) => (
                      <div
                        key={route.id}
                        className="card"
                        style={selected?.id === route.id ? { outline: "2px solid var(--teal)", margin: 0 } : { margin: 0 }}
                      >
                        <h3 style={{ marginTop: 0 }}>{route.name}</h3>
                        <p className="muted">
                          {route.difficulty}
                          {route.durationLabel ? ` · ${route.durationLabel}` : ""}
                          {route.distanceLabel ? ` · ${route.distanceLabel}` : ""}
                          {route.area ? ` · ${route.area}` : ""}
                        </p>
                        {route.skills && <p><strong>Skills:</strong> {route.skills}</p>}
                        {route.notes && <p>{route.notes}</p>}
                        <p>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedId(route.id);
                              document.getElementById("route-map")?.scrollIntoView({ behavior: "smooth" });
                            }}
                          >
                            {selected?.id === route.id ? "Showing on map" : "Show on map"}
                          </button>
                        </p>
                        {isInstructor && (
                          <p>
                            <button
                              type="button"
                              className="secondary"
                              onClick={() => {
                                setEditingRouteId(route.id);
                                setRouteForm({
                                  name: route.name,
                                  difficulty: route.difficulty,
                                  area: route.area,
                                  durationLabel: route.durationLabel,
                                  distanceLabel: route.distanceLabel,
                                  skills: route.skills,
                                  notes: route.notes,
                                  startPoint: route.startPoint,
                                });
                              }}
                            >
                              Amend
                            </button>{" "}
                            <button type="button" className="danger" onClick={() => deleteRoute(route)}>
                              Delete
                            </button>
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {selected && (
        <div className="card" id="route-map">
          <h3 style={{ marginTop: 0 }}>{selected.name} on the map</h3>
          <p className="muted">
            {selected.difficulty}
            {selected.durationLabel ? ` · ${selected.durationLabel}` : ""}
            {selected.distanceLabel ? ` · ${selected.distanceLabel}` : ""}
            {selected.skills ? ` · ${selected.skills}` : ""}
          </p>
          {selected.notes && <p>{selected.notes}</p>}
          <iframe
            title={`Map of ${selected.name}`}
            src={`https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed`}
            style={{ width: "100%", height: 360, border: 0, borderRadius: 12 }}
            loading="lazy"
          />
          <p className="muted">
            The map shows the start area — plan your loop from there with your
            instructor. Practice loop, not an official test route.
          </p>
          <p>
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`}
              target="_blank"
              rel="noreferrer"
            >
              <button type="button">Open in Google Maps</button>
            </a>{" "}
            <a
              href={`https://waze.com/ul?q=${encodeURIComponent(mapQuery)}`}
              target="_blank"
              rel="noreferrer"
            >
              <button type="button" className="secondary">Open in Waze</button>
            </a>
          </p>
        </div>
      )}

      {isPupil && (
        <>
          <h2>My junctions</h2>
          <p className="muted">
            Tricky today, confident tomorrow. Click the map to drop a pin on
            a junction that catches you out, save it, practise it on your
            loops, and mark it mastered when you have it sorted. Amber pins
            are to practise, green pins are mastered.{" "}
            {junctionCounts.all} saved · {junctionCounts.toPractise} to
            practise · {junctionCounts.mastered} mastered.
          </p>
          {mapAvailable ? (
            <div className="card">
              <JunctionMap
                pins={junctions}
                draftPin={
                  junctionForm.lat !== null && junctionForm.lng !== null
                    ? { lat: junctionForm.lat, lng: junctionForm.lng }
                    : null
                }
                selectedId={selectedJunctionId}
                onMapClick={(lat, lng) =>
                  setJunctionForm((f) => ({ ...f, lat, lng }))
                }
                onPinClick={(id) => setSelectedJunctionId(id)}
                onUnavailable={() => setMapAvailable(false)}
              />
              <p className="muted">
                {junctionForm.lat !== null
                  ? "Pin dropped — name the junction below and save it. Click the map again to move the pin."
                  : "Click the map to drop a pin on a tricky junction."}
              </p>
            </div>
          ) : (
            <p className="card">
              The map could not load, so add junctions with the form below —
              everything else still works.
            </p>
          )}
          <div className="card">
            <h3 style={{ marginTop: 0 }}>
              {editingJunctionId ? "Amend junction" : "Mark a tricky junction"}
            </h3>
            <label>
              Junction name
              <input
                value={junctionForm.name}
                onChange={(e) => setJunctionForm({ ...junctionForm, name: e.target.value })}
                placeholder="e.g. Fishbourne roundabout"
              />
            </label>
            <label>
              Junction type
              <select
                value={junctionForm.junctionType}
                onChange={(e) =>
                  setJunctionForm({ ...junctionForm, junctionType: e.target.value })
                }
              >
                {JUNCTION_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              What makes this junction tricky? (optional)
              <textarea
                rows={3}
                value={junctionForm.notes}
                onChange={(e) => setJunctionForm({ ...junctionForm, notes: e.target.value })}
                placeholder="What catches you out? What will you do differently?"
              />
            </label>
            {junctionForm.lat !== null && junctionForm.lng !== null && (
              <p className="muted">
                Pin at {junctionForm.lat.toFixed(5)}, {junctionForm.lng.toFixed(5)}.{" "}
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setJunctionForm({ ...junctionForm, lat: null, lng: null })}
                >
                  Remove pin
                </button>
              </p>
            )}
            <p>
              <button type="button" onClick={saveJunction} disabled={savingJunction}>
                {savingJunction
                  ? "Saving…"
                  : editingJunctionId
                    ? "Save amended junction"
                    : "Save junction to practise"}
              </button>{" "}
              {editingJunctionId && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setJunctionForm({ name: "", notes: "", junctionType: "Roundabout", lat: null, lng: null });
                    setEditingJunctionId("");
                  }}
                >
                  Cancel
                </button>
              )}
            </p>
            <label>
              Show
              <select value={junctionFilter} onChange={(e) => setJunctionFilter(e.target.value)}>
                <option>All</option>
                <option>To practise</option>
                <option>Mastered</option>
              </select>
            </label>
          </div>

          {visibleJunctions.length === 0 ? (
            <p className="card">
              {junctions.length === 0
                ? "Drop your first pin — mark a junction on the map and it will appear here, ready for your next practice drive."
                : "Nothing under that filter yet."}
            </p>
          ) : (
            visibleJunctions.map((junction) => (
              <div
                key={junction.id}
                className="card"
                style={
                  selectedJunctionId === junction.id
                    ? { outline: "2px solid var(--teal)" }
                    : undefined
                }
                onClick={() => setSelectedJunctionId(junction.id)}
              >
                <h3 style={{ marginTop: 0 }}>{junction.name}</h3>
                <p className="muted">
                  {junction.junctionType ? `${junction.junctionType} · ` : ""}
                  {junction.status === "mastered" ? "Mastered" : "To practise"}
                  {junction.lat !== null ? " · pinned on map" : ""}
                </p>
                {junction.notes && <p>{junction.notes}</p>}
                <p>
                  {junction.status === "to_practise" ? (
                    <button type="button" onClick={() => setJunctionStatus(junction, "mastered")}>
                      Mark as mastered
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => setJunctionStatus(junction, "to_practise")}
                    >
                      Move back to practise
                    </button>
                  )}{" "}
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => {
                      setEditingJunctionId(junction.id);
                      setJunctionForm({
                        name: junction.name,
                        notes: junction.notes,
                        junctionType: junction.junctionType || "Roundabout",
                        lat: junction.lat,
                        lng: junction.lng,
                      });
                    }}
                  >
                    Amend
                  </button>{" "}
                  <button type="button" className="danger" onClick={() => deleteJunction(junction)}>
                    Delete
                  </button>
                </p>
              </div>
            ))
          )}
        </>
      )}

      <h2>Practice guide</h2>
      <p className="muted">
        Practice with purpose — a calmer way to prepare: pick one focus,
        drive it gently, then reflect on what improved.
      </p>
      <div className="grid">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>1. Start with one focus</h3>
          <p>
            Choose a single skill for the drive — roundabouts, observations
            or speed control — so practice stays calm and purposeful. Pick a
            loop that matches, look at the map before you set off, and agree
            the plan with your instructor or supervisor.
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>2. Say what you see</h3>
          <p>
            Quietly narrate hazards, signs and mirrors. It builds awareness
            and helps your instructor understand your thinking.
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>3. Use the MSPSL routine</h3>
          <p>
            Mirror, signal, position, speed, look. A steady routine makes
            junctions feel predictable rather than rushed.
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>4. Review tricky moments</h3>
          <p>
            After each drive, note one junction to revisit — drop a pin on
            it above. Small, specific goals beat trying to fix everything
            at once.
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>5. Finish with a win</h3>
          <p>
            End on a road you know well. Confidence grows when practice
            feels achievable, not exhausting.
          </p>
        </div>
      </div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>It&rsquo;s not about memorising a route.</h3>
        <p>
          It&rsquo;s about feeling ready for whatever road comes next. Pick a
          loop, mark the junctions that matter, and build confidence one
          road at a time.
        </p>
      </div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Before you set off</h3>
        <ul>
          <li>Provisional licence with you, and L plates fitted front and back.</li>
          <li>Insured for the car you are driving, with a qualified supervisor beside you.</li>
          <li>Seat, mirrors and head restraint set before you move off.</li>
          <li>Fuel, weather and daylight checked for the length of the loop.</li>
          <li>Phone away — your supervisor handles directions.</li>
        </ul>
      </div>
    </div>
  );
}
