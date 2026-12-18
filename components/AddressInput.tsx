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
      // Places API (New) — the only Places API new Google Cloud
      // projects can enable — uses the PlaceAutocompleteElement
      // web component instead of the legacy Autocomplete widget.
      const places = w.google.maps.places as unknown as {
        PlaceAutocompleteElement?: new (options: Record<string, unknown>) => HTMLElement & {
          addEventListener: (event: string, handler: (e: unknown) => void) => void;
        };
        Autocomplete?: unknown;
      };
      if (places.PlaceAutocompleteElement && inputRef.current.parentElement) {
        const element = new places.PlaceAutocompleteElement({
          includedRegionCodes: ["gb"],
        });
        element.style.width = "100%";
        // Show the existing address when editing (amend form).
        const initial = inputRef.current.value;
        if (initial) (element as unknown as { value?: string }).value = initial;
        if (placeholder) element.setAttribute("placeholder", placeholder);
        // Keep the typed text in sync too, so an address Google
        // doesn't suggest can still be entered by hand.
        element.addEventListener("input", () => {
          const typed = (element as unknown as { value?: string }).value;
          if (typeof typed === "string") onChangeRef.current(typed);
        });
        element.addEventListener("gmp-select", async (event: unknown) => {
          const prediction = (event as { placePrediction?: { toPlace: () => {
            fetchFields: (options: { fields: string[] }) => Promise<void>;
            formattedAddress?: string;
            displayName?: string;
          } } }).placePrediction;
          if (!prediction) return;
          const place = prediction.toPlace();
          await place.fetchFields({ fields: ["formattedAddress", "displayName"] });
          const address = place.formattedAddress || place.displayName;
          if (address) onChangeRef.current(address);
        });
        inputRef.current.style.display = "none";
        inputRef.current.required = false;
        inputRef.current.parentElement.insertBefore(element, inputRef.current);
        return;
      }
      const autocomplete = new (places.Autocomplete as new (
        input: HTMLInputElement,
        options: Record<string, unknown>,
      ) => {
        addListener: (event: string, handler: () => void) => void;
        getPlace: () => { formatted_address?: string; name?: string };
      })(inputRef.current, {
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
