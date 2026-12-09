"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { UT_SESSION_EVENT, readUtSession } from "./utSession";

// Loaded only in a tab with an active session, so regular visitors never download rrweb.
const UtRecorderWidget = dynamic(() => import("./UtRecorderWidget"), { ssr: false });

export default function UtRecorderGate() {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const sync = () => setActive(!!readUtSession());
    sync();
    window.addEventListener(UT_SESSION_EVENT, sync);
    return () => window.removeEventListener(UT_SESSION_EVENT, sync);
  }, []);

  return active ? <UtRecorderWidget /> : null;
}
