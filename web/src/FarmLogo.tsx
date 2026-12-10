import type { FarmType } from "./api";

type Props = {
  type: FarmType;
  size?: number;
  title?: string;
};

export function FarmLogo({ type, size = 36, title }: Props) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 64 64",
    role: "img" as const,
    "aria-label": title || type,
  };

  if (type === "orchard") {
    return (
      <svg {...common}>
        <circle cx="32" cy="28" r="18" fill="#2f5d3a" />
        <circle cx="22" cy="24" r="8" fill="#3f7a4c" />
        <circle cx="40" cy="22" r="7" fill="#3f7a4c" />
        <rect x="29" y="40" width="6" height="14" rx="2" fill="#6b4f2e" />
        <circle cx="26" cy="30" r="3" fill="#c45c3e" />
        <circle cx="36" cy="34" r="2.5" fill="#c45c3e" />
      </svg>
    );
  }

  if (type === "rice") {
    return (
      <svg {...common}>
        <ellipse cx="32" cy="48" rx="22" ry="6" fill="#7eb7b2" />
        <path
          d="M32 46 V18 M26 44 C26 30 20 24 14 18 M38 44 C38 30 44 24 50 18"
          stroke="#2a6f6b"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
        <circle cx="14" cy="16" r="3" fill="#d2b56a" />
        <circle cx="50" cy="16" r="3" fill="#d2b56a" />
        <circle cx="32" cy="14" r="3.5" fill="#d2b56a" />
      </svg>
    );
  }

  if (type === "wheat") {
    return (
      <svg {...common}>
        <path
          d="M32 52 V18 M24 46 C24 34 18 28 12 22 M40 46 C40 34 46 28 52 22 M28 40 C22 32 20 26 16 20 M36 40 C42 32 44 26 48 20"
          stroke="#a67c2d"
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />
        <ellipse cx="32" cy="14" rx="5" ry="7" fill="#d2b56a" />
        <ellipse cx="12" cy="20" rx="3" ry="5" fill="#c9a84c" />
        <ellipse cx="52" cy="20" rx="3" ry="5" fill="#c9a84c" />
      </svg>
    );
  }

  if (type === "vegetable") {
    return (
      <svg {...common}>
        <path d="M32 50 C20 42 18 28 26 20 C30 28 34 28 38 20 C46 28 44 42 32 50 Z" fill="#3f7d2e" />
        <path d="M32 22 C30 14 34 10 38 8 C36 16 34 20 32 22 Z" fill="#6aa84f" />
        <circle cx="28" cy="34" r="3" fill="#f0d35a" />
        <circle cx="36" cy="38" r="2.5" fill="#e07a3a" />
      </svg>
    );
  }

  if (type === "greenhouse") {
    return (
      <svg {...common}>
        <path d="M10 40 V28 L32 12 L54 28 V40 Z" fill="#9ec4cf" />
        <path d="M10 40 H54 V50 H10 Z" fill="#3a6d7a" />
        <path d="M32 12 V50" stroke="#2f5763" strokeWidth="2" />
        <rect x="28" y="38" width="8" height="12" fill="#24515c" />
        <circle cx="22" cy="34" r="3" fill="#3f7d2e" />
        <circle cx="42" cy="32" r="3" fill="#3f7d2e" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <rect x="8" y="34" width="48" height="14" rx="3" fill="#6b5a3e" />
      <path d="M12 34 C18 22 28 18 32 18 C36 18 46 22 52 34" fill="#8a7654" />
      <path d="M20 34 C24 26 28 24 32 24 C36 24 40 26 44 34" fill="#a89068" />
    </svg>
  );
}
