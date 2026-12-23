"use client";

import { usePetal } from "@/components/studio-context";

export default function Preloader({ ready }: { ready: boolean }) {
    const petal = usePetal();
    return ready ? null : (
        <div id="preloader" role="status">
            <span>{petal ? "Petal Stories" : "Roselanes by Jeev"}</span>
            <small>Opening gallery…</small>
        </div>
    );
}
