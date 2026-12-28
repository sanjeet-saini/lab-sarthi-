import Link from "next/link";
export default function Forbidden() {
  return <main><h1>403 · Permission denied</h1><p>You don't have access to this page.</p><Link href="/dashboard">Return to dashboard</Link></main>;
}
