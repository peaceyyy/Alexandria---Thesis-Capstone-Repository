import { Check, Circle } from "lucide-react";
import { getPasswordRequirements } from "@/lib/auth/auth-validation";

export function PasswordStrength({
  id = "sign-up-password-strength",
  matchId = "sign-up-password-match",
  password,
  confirmPassword,
}: {
  id?: string;
  matchId?: string;
  password?: string;
  confirmPassword?: string;
}) {
  const pw = password || "";
  const cpw = confirmPassword || "";
  const rules = getPasswordRequirements(pw);
  const metCount = rules.filter((rule) => rule.met).length;
  const matchMet = pw.length > 0 && pw === cpw;

  return (
    <div id={id} className="flex flex-col gap-2.5 pt-0.5">
      <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
        {rules.map((rule, index) => {
          const active = index < metCount;
          return (
            <span
              key={rule.id}
              className={`h-1 rounded-full transition-colors duration-150 ease-out motion-reduce:transition-none ${
                active
                  ? metCount === rules.length
                    ? "bg-[var(--color-success)]"
                    : "bg-[var(--color-brand-bright)]"
                  : "bg-[var(--color-separator-mid)]"
              }`}
            />
          );
        })}
      </div>

      {pw.length > 0 ? (
        <p className="sr-only" aria-live="polite">
          {metCount} of {rules.length} password requirements met.
        </p>
      ) : null}

      <ul className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs max-[420px]:grid-cols-1">
        {rules.map((rule, index) => (
          <li
            key={rule.id}
            className={`flex items-center gap-1.5 transition-colors duration-150 ease-out motion-reduce:transition-none ${
              index === 0 ? "min-[421px]:col-span-2" : ""
            } ${
              rule.met
                ? "text-[var(--color-success)]"
                : "text-[var(--color-text-muted)]"
            }`}
          >
            {rule.met ? (
              <Check size={13} aria-hidden className="shrink-0" />
            ) : (
              <Circle size={13} aria-hidden className="shrink-0" />
            )}
            <span className="sr-only">{rule.met ? "Met: " : "Required: "}</span>
            <span>{rule.label}</span>
          </li>
        ))}
      </ul>

      {cpw.length > 0 ? (
        <p
          id={matchId}
          aria-live="polite"
          className={`flex items-center gap-1.5 text-xs font-medium ${
            matchMet
              ? "text-[var(--color-success)]"
              : "text-[var(--color-danger-text)]"
          }`}
        >
          {matchMet ? (
            <Check size={13} aria-hidden className="shrink-0" />
          ) : (
            <Circle size={13} aria-hidden className="shrink-0" />
          )}
          <span>{matchMet ? "Passwords match" : "Passwords do not match"}</span>
        </p>
      ) : null}
    </div>
  );
}
