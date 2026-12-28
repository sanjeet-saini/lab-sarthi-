"use client";
import { useState } from "react";
import { LockKeyhole } from "lucide-react";
import { IconField } from "./icon-field";
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789-_!@#%";
function generate() {
  // 61 characters: values of 244 and more would favour the first ones.
  let password = "";
  while (password.length < 16)
    for (const value of crypto.getRandomValues(new Uint8Array(32)))
      if (value < 244 && password.length < 16)
        password += LETTERS[value % LETTERS.length];
  return password;
}
export function passwordStrength(password: string): 0 | 1 | 2 | 3 {
  if (!password) return 0;
  if (password.length < 12) return 1;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((kind) =>
    kind.test(password),
  ).length;
  return new Set(password).size >= 8 && (kinds >= 3 || password.length >= 20)
    ? 3
    : 2;
}
const WORDS = ["", "Too short", "Good", "Strong"];
/** Optional password of a new account; the server asks for 12 characters or none. */
export function NewPassword() {
  const [value, setValue] = useState("");
  const [shown, setShown] = useState(false);
  const strength = passwordStrength(value);
  return (
    <div className="new-password">
      <label htmlFor="new-password">Password (optional)</label>
      <IconField icon={LockKeyhole}>
        <input
          id="new-password"
          name="password"
          type={shown ? "text" : "password"}
          minLength={12}
          maxLength={256}
          autoComplete="new-password"
          aria-describedby="new-password-help"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </IconField>
      <div className="strength" data-level={strength} aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <small id="new-password-help">
        {WORDS[strength] ? `${WORDS[strength]}. ` : ""}At least 12 characters,
        or leave empty to keep using email sign-in codes.
      </small>
      <div className="new-password-tools">
        <button
          type="button"
          onClick={() => {
            setValue(generate());
            setShown(true);
          }}
        >
          Generate password
        </button>
        <button
          type="button"
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          {shown ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}
