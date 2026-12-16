"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { authGateway, type AuthGateway } from "@/lib/auth/auth-gateway";
import { isUscEmail, normalizeEmail } from "@/lib/auth/auth-validation";

export const RESEND_COOLDOWN_SECONDS = 60;
const COOLDOWN_STORAGE_PREFIX = "alex:resend-cooldown:";
const COOLDOWN_CHANGE_EVENT = "alexandria:resend-cooldown-change";

type ResendFeedback = {
  tone: "success" | "error";
  message: string;
};

function subscribeToCooldown(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(COOLDOWN_CHANGE_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(COOLDOWN_CHANGE_EVENT, onStoreChange);
  };
}

function getServerSnapshot(): number | null {
  return null;
}

function readCooldownExpiry(email: string): number | null {
  if (typeof window === "undefined" || !email) {
    return null;
  }

  try {
    const raw = window.sessionStorage.getItem(
      `${COOLDOWN_STORAGE_PREFIX}${email}`,
    );
    if (!raw) return null;
    const expiresAt = Number(raw);
    return Number.isFinite(expiresAt) ? expiresAt : null;
  } catch {
    return null;
  }
}

function writeCooldownExpiry(email: string, expiresAt: number) {
  if (typeof window === "undefined" || !email) {
    return;
  }

  try {
    window.sessionStorage.setItem(
      `${COOLDOWN_STORAGE_PREFIX}${email}`,
      String(expiresAt),
    );
    window.dispatchEvent(new Event(COOLDOWN_CHANGE_EVENT));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

export function useResendVerification(
  gateway: AuthGateway = authGateway,
  trackedEmail = "",
) {
  const normalizedTracked = normalizeEmail(trackedEmail);
  const getSnapshot = useCallback(
    () => readCooldownExpiry(normalizedTracked),
    [normalizedTracked],
  );
  const storedExpiry = useSyncExternalStore(
    subscribeToCooldown,
    getSnapshot,
    getServerSnapshot,
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [resending, setResending] = useState(false);
  const [feedback, setFeedback] = useState<ResendFeedback | null>(null);

  const rawRemainingSeconds =
    storedExpiry && storedExpiry > nowMs
      ? Math.ceil((storedExpiry - nowMs) / 1000)
      : 0;
  const cooldownSeconds = Math.min(RESEND_COOLDOWN_SECONDS, rawRemainingSeconds);
  const isCoolingDown = cooldownSeconds > 0;

  useEffect(() => {
    if (!isCoolingDown) {
      return;
    }

    const syncTimer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, 0);
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => {
      window.clearTimeout(syncTimer);
      window.clearInterval(interval);
    };
  }, [isCoolingDown]);

  const resend = useCallback(
    async (rawEmail: string) => {
      const email = normalizeEmail(rawEmail);

      if (!isUscEmail(email)) {
        setFeedback({
          tone: "error",
          message: "Use your @usc.edu.ph email address.",
        });
        return false;
      }

      const currentNow = Date.now();
      const existingExpiry = readCooldownExpiry(email);
      if (resending || (existingExpiry !== null && existingExpiry > currentNow)) {
        return false;
      }

      setResending(true);
      setFeedback(null);
      const result = await gateway.resendVerification(email);
      setResending(false);

      if (result.error) {
        if (result.error.code === "RATE_LIMITED") {
          const hitNow = Date.now();
          writeCooldownExpiry(email, hitNow + RESEND_COOLDOWN_SECONDS * 1000);
          setNowMs(hitNow);
        }

        setFeedback({
          tone: "error",
          message: result.error.message,
        });
        return false;
      }

      const sentNow = Date.now();
      writeCooldownExpiry(email, sentNow + RESEND_COOLDOWN_SECONDS * 1000);
      setNowMs(sentNow);
      setFeedback({
        tone: "success",
        message: `A fresh verification link was sent to ${result.data.email}.`,
      });
      return true;
    },
    [gateway, resending],
  );

  return {
    cooldownSeconds,
    resending,
    feedback,
    setFeedback,
    resend,
  };
}
