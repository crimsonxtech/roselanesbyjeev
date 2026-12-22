"use client";

import { useState } from "react";
export default function PinGate({ check, onUnlock }: { check: (pin: string) => Promise<void>; onUnlock: () => void }) {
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
                <h2>Private Gallery</h2>
                <p>Enter your couple or guest PIN</p>

                <input
                    id="pinInput"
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

                <button id="pinBtn" onClick={submit}>
                    Continue
                </button>

                <p id="pinError">{error}</p>
            </div>
        </div>
    );
}
