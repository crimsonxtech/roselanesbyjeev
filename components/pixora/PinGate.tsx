"use client";

import { usePetal } from "@/components/studio-context";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { useState } from "react";
export default function PinGate({ check, onUnlock }: { check: (pin: string) => Promise<void>; onUnlock: () => void }) {
    const petal = usePetal();
    const [value, setValue] = useState("");
    const [error, setError] = useState("");

    const [busy, setBusy] = useState(false);
    const submit = async () => {
        if (busy) return;
        setBusy(true);
        try {
            await check(value);
            onUnlock();
        } catch (e) {
            setError((e as Error).message);
            setValue("");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div id="pinOverlay">
            <div className="pinBox">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                    className="gate-brand"
                    src={petal ? "/petalstories/logo-pink.svg" : "/brand/logo.svg"}
                    alt={petal ? "Petal Stories" : "Roselanes by Jeev"}
                />
                <div className="gate-rule">
                    <LockKeyhole size={16} />
                </div>
                <h2>Private gallery</h2>
                <p>Enter your client or guest PIN</p>

                <input
                    id="pinInput"
                    aria-label="Gallery PIN"
                    type="password"
                    maxLength={8}
                    placeholder="Enter PIN"
                    inputMode="numeric"
                    autoComplete="off"
                    autoFocus
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && submit()}
                />

                <button id="pinBtn" disabled={busy || !value} onClick={submit}>
                    {busy ? "Opening…" : "Open gallery"} <ArrowRight size={17} />
                </button>

                <p id="pinError" role="alert">
                    {error}
                </p>
            </div>
        </div>
    );
}
