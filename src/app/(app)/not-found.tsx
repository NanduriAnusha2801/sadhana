import Link from "next/link";

export default function NotFound() {
  return (
    <div className="space-y-5">
      <h1 className="text-4xl">That sloka isn&apos;t here</h1>
      <p className="text-lg text-soft">It may have been deleted.</p>
      <Link href="/" className="btn btn-main">
        Go to today
      </Link>
    </div>
  );
}
