import Link from "next/link";

export default function Logo({ href = "/", name = "EZ2Config" }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.ico"
        alt=""
        width={28}
        height={28}
        className="object-contain"
      />

      <span className="text-xl font-semibold tracking-tight">
        {name}
      </span>
    </Link>
  );
}