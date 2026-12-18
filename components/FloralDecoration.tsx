import type { ReactNode } from "react";

export function FloralFrame({ children, showCorners = true }: {
  children: ReactNode;
  showCorners?: boolean;
}) {
  return (
    <div className="stationery">
      {showCorners && <div className="meadow" aria-hidden="true" />}
      {children}
    </div>
  );
}

export function Sprig() {
  return (
    <svg viewBox="0 0 72 22" width="72" height="22" fill="currentColor" aria-hidden="true">
      <path d="M71 11C53 15 29 14 9 10" fill="none" stroke="currentColor" strokeWidth=".9"/>
      <path d="M16 11Q5 12 0 5Q12 5 16 11M29 13Q20 11 17 1Q26 4 29 13M45 13Q34 11 32 4Q42 5 45 13M21 12Q11 12 8 19Q18 18 21 12M37 13Q27 13 23 22Q34 20 37 13M54 13Q45 13 42 20Q51 18 54 13" />
    </svg>
  );
}
