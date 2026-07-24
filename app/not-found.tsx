import Link from "next/link";

export default function NotFound() {
  return <main className="center-page"><img src="/brand/svg/color-variants/logo-wordmark-primary.svg" alt="Samara" /><p className="eyebrow">Not found</p><h1>This page is unavailable.</h1><p className="muted">The link may be invalid, expired, or outside your access.</p><Link href="/" className="button button-primary">Return home</Link></main>;
}
