"use client";

import { useState } from "react";
import type { Wish } from "@/lib/holidayWishes";

const LABEL: Record<Wish["status"], string> = { pending: "Waiting", published: "On the tree", hidden: "Hidden" };

/** Local review list: publish a wish to the tree, hide it, or delete it. */
export default function WishReview({ initial }: { initial: Wish[] }) {
  const [list, setList] = useState(initial);
  const set = async (id: string, status: Wish["status"] | "delete") => {
    const res = await fetch("/api/heads-in-harmony/wishes/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (!res.ok) return;
    setList((l) => (status === "delete" ? l.filter((w) => w.id !== id) : l.map((w) => (w.id === id ? { ...w, status } : w))));
  };
  return (
    <main style={{ maxWidth: 760, margin: "0 auto", padding: "120px 16px 80px", fontFamily: "var(--font-body), system-ui, sans-serif" }}>
      <h1 style={{ fontSize: 28, margin: "0 0 8px" }}>Holiday messages</h1>
      <p style={{ margin: "0 0 28px", opacity: 0.7 }}>
        Local review. Only wishes marked &ldquo;On the tree&rdquo; are shown. On the live site this step happens in the Webflow CMS.
      </p>
      {list.length === 0 && <p style={{ opacity: 0.7 }}>No messages yet.</p>}
      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 12 }}>
        {list.map((w) => (
          <li key={w.id} style={{ border: "1px solid var(--line)", borderRadius: 10, padding: "14px 16px" }}>
            <p style={{ margin: "0 0 6px", fontSize: 17 }}>{w.text}</p>
            <p style={{ margin: "0 0 12px", fontSize: 13, opacity: 0.65 }}>
              {w.from || "No name"} · {new Date(w.createdAt).toLocaleString("en-GB")} · <strong>{LABEL[w.status]}</strong>
              {w.private && <> · <strong>Private, not for the tree</strong></>}
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {w.status !== "published" && !w.private && <Btn onClick={() => set(w.id, "published")} primary>Put on the tree</Btn>}
              {w.status !== "hidden" && <Btn onClick={() => set(w.id, "hidden")}>Hide</Btn>}
              <Btn onClick={() => set(w.id, "delete")}>Delete</Btn>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}

function Btn({ children, onClick, primary }: { children: React.ReactNode; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        minHeight: 36,
        padding: "0 14px",
        borderRadius: 999,
        border: "1px solid var(--fg)",
        background: primary ? "var(--fg)" : "transparent",
        color: primary ? "var(--bg-0)" : "var(--fg)",
        font: "inherit",
        fontSize: 14,
        cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}
