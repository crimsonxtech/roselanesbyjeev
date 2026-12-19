import type { Metadata } from "next";

// Both studios share the parent host for sign-in and dashboard sessions.
export function dashboardMetadata(studio: string | undefined, page: string): Metadata {
  const petal = studio === "petalstories";
  return {
    title: `${petal ? "Petal Stories" : "Roselanes by Jeev"} | ${page}`,
    icons: { icon: petal ? "/petalstories/icon.svg" : "/brand/favicon.png" },
  };
}
