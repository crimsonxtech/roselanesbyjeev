"use client";
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export function StudioName({ petal }: { petal: boolean }) {
  return (
    <span
      className="studio-name"
      role="img"
      aria-label={petal ? "Petal Stories" : "Roselanes by Jeev"}
      style={{ maskImage: petal ? "url(/petalstories/logo-pink.svg)" : "url(/brand/logo.svg)" }}
    />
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
