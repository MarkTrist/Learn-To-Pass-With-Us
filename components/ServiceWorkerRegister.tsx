"use client";

import { useEffect } from "react";

/** Registers the PWA service worker (installability + push).
 * Network-first worker, so this never serves stale pages. */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);
  return null;
}
