"use client";

import { useEffect, useRef } from "react";

/**
 * Address field with Google Places suggestions, so pupils pick
 * the exact address Google knows — the same wording then goes
 * into the instructor's calendar entry and its Maps/Waze links,
 * with no ambiguity about pickup/drop-off.
 *
 * Needs NEXT_PUBLIC_GOOGLE_MAPS_API_KEY (a browser key restricted
 * to this site, Places API enabled). Without it — or if the
 * script fails to load — this is simply a normal text input, so
 * sign-up and booking never break.
 */
let mapsScriptPromise: Promise<boolean> | null = null;

function loadMapsScript(): Promise<boolean> {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!key) return Promise.resolve(false);
  if (typeof window === "undefined") return Promise.resolve(false);
  const w = window as unknown as { google?: { maps?: { places?: unknown } } };
  if (w.google?.maps?.places) return Promise.resolve(true);
  if (!mapsScriptPromise) {
    mapsScriptPromise = new Promise((resolve) => {
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&libraries=places&language=en-GB&region=GB`;
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    });
  }
  return mapsScriptPromise;
}

export default function AddressInput({
  value,
  onChange,
  placeholder,
  required,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    let cancelled = false;
    loadMapsScript().then((ok) => {
      if (!ok || cancelled || !inputRef.current) return;
      const w = window as unknown as {
        google: {
          maps: {
            places: {
              Autocomplete: new (
                input: HTMLInputElement,
                options: Record<string, unknown>,
              ) => {
                addListener: (event: string, handler: () => void) => void;
                getPlace: () => { formatted_address?: string; name?: string };
              };
            };
          };
        };
      };
      const autocomplete = new w.google.maps.places.Autocomplete(inputRef.current, {
        componentRestrictions: { country: "gb" },
        fields: ["formatted_address", "name"],
        types: ["address"],
      });
      autocomplete.addListener("place_changed", () => {
        const place = autocomplete.getPlace();
        const address = place.formatted_address || place.name;
        if (address) onChangeRef.current(address);
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <input
      ref={inputRef}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      required={required}
      autoComplete="off"
    />
  );
}
