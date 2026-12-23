/** Validates a `?next=` redirect target so it can only ever point somewhere on this origin.
 * The login page used to hand this value straight to `window.location.href` — a crafted login
 * link (`/login?next=https://evil.example/phish`) could send a user who just authenticated for
 * real to an attacker's site. `startsWith("/")` alone isn't enough: `//evil.example` and
 * `/\evil.example` are both browser-navigable, protocol-relative ways off this origin. */
export function safeNextPath(nextUrl: string | null): string | null {
  if (!nextUrl || !nextUrl.startsWith("/") || nextUrl.startsWith("//") || nextUrl.startsWith("/\\")) {
    return null;
  }
  return nextUrl;
}
