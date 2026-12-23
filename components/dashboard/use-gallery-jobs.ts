"use client";
import { useState, useEffect } from "react";
import { GalleryJobs } from "./gallery-jobs";

const stores = new Map<string, GalleryJobs>();
export function useGalleryJobs(user: string, petal: boolean) {
  const [store, setStore] = useState<GalleryJobs>();
  useEffect(() => {
    const key = user + ":" + petal;
    const jobs = stores.get(key) ?? new GalleryJobs(petal, user);
    stores.set(key, jobs);
    setStore(jobs);
  }, [user, petal]);
  return store;
}
