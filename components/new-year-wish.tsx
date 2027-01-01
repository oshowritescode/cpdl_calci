"use client";

import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { Sparkles, X } from "lucide-react";
import { CpdlEmblem } from "@/components/cpdl-emblem";

const CONFETTI = [
  { left: "4%", delay: "0s", duration: "7s", color: "#ffd166", drift: "26px", size: 7 },
  { left: "10%", delay: "1.4s", duration: "8s", color: "#ffffff", drift: "-18px", size: 6 },
  { left: "17%", delay: "2.2s", duration: "6.5s", color: "#ffb703", drift: "22px", size: 8 },
  { left: "24%", delay: "0.7s", duration: "7.6s", color: "#ff7b7b", drift: "-24px", size: 6 },
  { left: "31%", delay: "3.1s", duration: "7.2s", color: "#ffd166", drift: "16px", size: 7 },
  { left: "38%", delay: "1.9s", duration: "8.4s", color: "#ffffff", drift: "-20px", size: 5 },
  { left: "45%", delay: "0.3s", duration: "6.8s", color: "#ffb703", drift: "28px", size: 8 },
  { left: "52%", delay: "2.6s", duration: "7.9s", color: "#ffd166", drift: "-16px", size: 6 },
  { left: "59%", delay: "1.1s", duration: "7.3s", color: "#ff7b7b", drift: "20px", size: 7 },
  { left: "66%", delay: "3.4s", duration: "8.1s", color: "#ffffff", drift: "-22px", size: 6 },
  { left: "73%", delay: "0.9s", duration: "6.9s", color: "#ffd166", drift: "18px", size: 8 },
  { left: "80%", delay: "2.9s", duration: "7.7s", color: "#ffb703", drift: "-26px", size: 6 },
  { left: "87%", delay: "1.6s", duration: "8.3s", color: "#ffffff", drift: "24px", size: 7 },
  { left: "94%", delay: "0.5s", duration: "7.1s", color: "#ffd166", drift: "-18px", size: 8 },
];

export function NewYearWish() {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState<number | null>(null);

  useEffect(() => {
    const today = new Date();
    if (today.getMonth() !== 0 || today.getDate() !== 1) return;

    const currentYear = today.getFullYear();
    const storageKey = `cpdl-new-year-wish-${currentYear}`;

    try {
      if (window.sessionStorage.getItem(storageKey) === "1") return;
      window.sessionStorage.setItem(storageKey, "1");
    } catch {
      // The wish still shows when session storage is unavailable.
    }

    setYear(currentYear);
    setOpen(true);
  }, []);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!open || year === null) return null;

  return (
    <div
      className="new-year-wish"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-year-title"
      onClick={() => setOpen(false)}
    >
      <div className="new-year-confetti" aria-hidden="true">
        {CONFETTI.map((piece, index) => (
          <span
            key={index}
            style={
              {
                left: piece.left,
                width: piece.size,
                height: piece.size * 1.7,
                background: piece.color,
                animationDelay: piece.delay,
                animationDuration: piece.duration,
                "--drift": piece.drift,
              } as CSSProperties
            }
          />
        ))}
      </div>

      <div
        className="new-year-card"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          className="new-year-close"
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close New Year wish"
        >
          <X size={17} strokeWidth={2} aria-hidden="true" />
        </button>

        <span className="new-year-logo">
          <CpdlEmblem />
        </span>

        <p className="new-year-kicker">
          <Sparkles size={14} strokeWidth={1.9} aria-hidden="true" />
          CPDL Sundry Portal
          <Sparkles size={14} strokeWidth={1.9} aria-hidden="true" />
        </p>

        <h2 id="new-year-title">
          Happy New Year <span>{year}</span>
        </h2>

        <p className="new-year-message">
          Wishing you a bright, safe and prosperous year ahead. May every day
          be powered with happiness, good health and success.
        </p>

        <div className="new-year-actions">
          <button
            className="new-year-button"
            type="button"
            onClick={() => setOpen(false)}
          >
            Continue to portal
          </button>
        </div>

        <p className="new-year-sign">From Osho, Brij and Vikas (BCC)</p>
      </div>
    </div>
  );
}
