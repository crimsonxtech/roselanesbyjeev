"use client";

import { useEffect, useRef, useState } from "react";
export default function PinModal({
    check,
    onFinish,
}: {
    check: (pin: string) => Promise<void>;
    onFinish: (ok: boolean) => void;
}) {
    const [value, setValue] = useState("");
    const [error, setError] = useState("");
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => inputRef.current?.focus(), []);

    const [busy, setBusy] = useState(false);
    const submit = async () => {
        if (busy) return;
        setBusy(true);
        try {
            await check(value);
            onFinish(true);
        } catch (e) {
            setError((e as Error).message);
            setValue("");
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onFinish(false);
        };
        document.addEventListener("keydown", onKey);
        return () => document.removeEventListener("keydown", onKey);
    }, [onFinish]);

    return (
        <div className="pin-modal-overlay" onClick={(e) => e.target === e.currentTarget && onFinish(false)}>
            <div className="pin-modal-box">
                <button className="pin-modal-close" aria-label="Cancel" onClick={() => onFinish(false)}>
                    ✕
                </button>
                <h2>Enter PIN</h2>
                <p className="pin-modal-hint">Enter the download PIN to save originals.</p>
                <input
                    ref={inputRef}
                    className="pin-modal-input"
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={8}
                    placeholder="Enter PIN"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && submit()}
                />
                <button className="pin-modal-btn" onClick={submit}>
                    Continue
                </button>
                <p className="pin-modal-error">{error}</p>
            </div>
        </div>
    );
}
