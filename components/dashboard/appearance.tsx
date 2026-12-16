"use client";
import { Moon, Sun, Aperture, Flower2 } from "lucide-react";
import { useEffect, useState } from "react";

export function StudioName({ petal }: { petal: boolean }) {
  const Mark = petal ? Flower2 : Aperture;
  return (
    <span className="studio-name">
      <Mark size={31} strokeWidth={1.4} />
      {petal ? "Petal Stories" : "Roselanes"}
      {!petal && <small>by Jeev</small>}
    </span>
  );
}

export function Appearance() {
  const [theme, setTheme] = useState("");
  useEffect(() => {
    try {
      setTheme(localStorage.getItem("studio-theme") || "");
    } catch {}
  }, []);
  function toggle() {
    const dark = theme ? theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    const next = dark ? "light" : "dark";
    setTheme(next);
    try {
      localStorage.setItem("studio-theme", next);
    } catch {}
  }
  return (
    <button
      className="icon-btn appearance"
      data-mode={theme}
      type="button"
      aria-label="Toggle light and dark mode"
      title="Toggle light and dark mode"
      onClick={toggle}
    >
      <Sun size={19} />
      <Moon size={19} />
    </button>
  );
}
