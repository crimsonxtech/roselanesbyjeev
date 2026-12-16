"use client";

import { createContext, useContext } from "react";

const PetalContext = createContext(false);
export const StudioProvider = PetalContext.Provider;
export const usePetal = () => useContext(PetalContext);

const OriginContext = createContext("");
export const StudioOriginProvider = OriginContext.Provider;
export const useStudioOrigin = () => useContext(OriginContext);
