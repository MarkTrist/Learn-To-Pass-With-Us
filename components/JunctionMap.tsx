"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Map for a pupil's tricky junctions (RouteReady port, Dec 2026).
 * Pupils click the map to drop a pin for a new junction; saved
 * junctions show as amber (to practise) / green (mastered) pins,
 * and clicking a pin selects that junction in the list.
 *
 * Uses the same browser key as address suggestions
 * (NEXT_PUBLIC_GOOGLE_MAPS_API_KEY, Maps JavaScript API enabled).
 * If the key is missing or the script fails, renders nothing and
 * reports via onUnavailable — the junction list/form still work.
 */

export type JunctionPin = {
  id: string;
  name: string;
  status: "to_practise" | "mastered";
  lat: number | null;
  lng: number | null;
};

const CHICHESTER = { lat: 50.8376, lng: -0.7749 };

type GMap = {
  setCenter: (c: { lat: number; lng: number }) => void;
  setZoom: (z: number) => void;
  addListener: (e: string, h: (ev: { latLng?: { lat: () => number; lng: () => number } }) => void) => void;
};
type GMarker = { setMap: (m: GMap | null) => void; addListener: (e: string, h: () => void) => void };
type GoogleMaps = {
  Map: new (el: HTMLElement, opts: Record<string, unknown>) => GMap;
  Marker: new (opts: Record<string, unknown>) => GMarker;
  SymbolPath: { CIRCLE: unknown };
};

let scriptPromise: Promise<boolean> | null = null;
function loadMaps(): Promise<boolean> {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!key || typeof window === "undefined") return Promise.resolve(false);
  const w = window as unknown as { google?: { maps?: GoogleMaps } };
  if (w.google?.maps?.Map) return Promise.resolve(true);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve) => {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src*="maps.googleapis.com/maps/api/js"]',
      );
      if (existing) {
        existing.addEventListener("load", () => resolve(Boolean(w.google?.maps?.Map)));
        existing.addEventListener("error", () => resolve(false));
        // Script may already have loaded without Map (places only build).
        setTimeout(() => resolve(Boolean(w.google?.maps?.Map)), 3000);
        return;
      }
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places,marker&language=en-GB&region=GB`;
      script.async = true;
      script.onload = () => resolve(Boolean(w.google?.maps?.Map));
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

export default function JunctionMap({
  pins,
  draftPin,
  selectedId,
  onMapClick,
  onPinClick,
  onUnavailable,
}: {
  pins: JunctionPin[];
  draftPin: { lat: number; lng: number } | null;
  selectedId: string;
  onMapClick: (lat: number, lng: number) => void;
  onPinClick: (id: string) => void;
  onUnavailable: () => void;
}) {
  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<GMap | null>(null);
  const markersRef = useRef<GMarker[]>([]);
  const [ready, setReady] = useState(false);
  const clickRef = useRef(onMapClick);
  clickRef.current = onMapClick;
  const pinClickRef = useRef(onPinClick);
  pinClickRef.current = onPinClick;

  useEffect(() => {
    let cancelled = false;
    loadMaps().then((ok) => {
      if (cancelled) return;
      const w = window as unknown as { google?: { maps?: GoogleMaps } };
      if (!ok || !w.google?.maps || !divRef.current) {
        onUnavailable();
        return;
      }
      if (!mapRef.current) {
        mapRef.current = new w.google.maps.Map(divRef.current, {
          center: CHICHESTER,
          zoom: 12,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });
        mapRef.current.addListener("click", (ev) => {
          if (ev.latLng) clickRef.current(ev.latLng.lat(), ev.latLng.lng());
        });
      }
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready || !mapRef.current) return;
    const w = window as unknown as { google?: { maps?: GoogleMaps } };
    if (!w.google?.maps) return;
    const maps = w.google.maps;
    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = [];
    for (const pin of pins) {
      if (pin.lat === null || pin.lng === null) continue;
      const marker = new maps.Marker({
        map: mapRef.current,
        position: { lat: pin.lat, lng: pin.lng },
        title: pin.name,
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: pin.id === selectedId ? 11 : 9,
          fillColor: pin.status === "mastered" ? "#1d9e57" : "#e8a13a",
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 2,
        },
      });
      marker.addListener("click", () => pinClickRef.current(pin.id));
      markersRef.current.push(marker);
    }
    if (draftPin) {
      const marker = new maps.Marker({
        map: mapRef.current,
        position: draftPin,
        title: "New junction pin",
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: 11,
          fillColor: "#2563eb",
          fillOpacity: 1,
          strokeColor: "#ffffff",
          strokeWeight: 2,
        },
      });
      markersRef.current.push(marker);
    }
  }, [ready, pins, draftPin, selectedId]);

  // Centre on the selected pin when it changes.
  useEffect(() => {
    if (!ready || !mapRef.current || !selectedId) return;
    const pin = pins.find((p) => p.id === selectedId);
    if (pin && pin.lat !== null && pin.lng !== null) {
      mapRef.current.setCenter({ lat: pin.lat, lng: pin.lng });
      mapRef.current.setZoom(15);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, selectedId]);

  return (
    <div
      ref={divRef}
      aria-label="Map of your tricky junctions — click to drop a pin"
      style={{ width: "100%", height: 360, borderRadius: 12, background: "#e8eef2" }}
    />
  );
}
