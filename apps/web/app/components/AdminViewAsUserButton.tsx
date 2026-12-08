import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Eye, Search, ShieldAlert, UserRound, X } from "lucide-react";

type ViewAsUserOption = {
  id: string;
  name: string | null;
  email: string;
  role: string;
  profileImageUrl: string | null;
};

function roleLabel(role: string) {
  switch (role) {
    case "project_manager":
      return "Project manager";
    case "editor":
      return "Editor";
    case "affiliate":
      return "Affiliate";
    case "customer":
    case "user":
      return "Client";
    default:
      return role;
  }
}

export function AdminViewAsUserButton() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<ViewAsUserOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ViewAsUserOption | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set("q", query.trim());
        const response = await fetch(`/api/admin/view-as-user?${params.toString()}`, {
          credentials: "same-origin",
          signal: controller.signal,
        });
        const data = (await response.json()) as { users?: ViewAsUserOption[]; error?: string };
        if (!response.ok || data.error) {
          setError(data.error || "Could not load user accounts.");
          setUsers([]);
        } else {
          setUsers(data.users ?? []);
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setError("Could not search user accounts right now.");
        }
      } finally {
        setLoading(false);
      }
    }, query.trim() ? 180 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const modal = open && typeof document !== "undefined"
    ? createPortal(
        <div
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
          onClick={(event) => {
            if (event.target === event.currentTarget && !submitting) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-view-as-user-title"
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4">
              <div>
                <h2 id="admin-view-as-user-title" className="text-base font-bold text-slate-900">
                  View as user
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Search any active user account to inspect EdiCut exactly as they see it.
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setOpen(false)}
                aria-label="Close View as user"
                className="inline-flex size-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5">
              <div className="relative">
                <Search
                  size={16}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  ref={inputRef}
                  type="search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.currentTarget.value);
                    setSelected(null);
                  }}
                  placeholder="Search by name or email (e.g. Mahatab)…"
                  autoComplete="off"
                  className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#7157ed] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7157ed]/20"
                />
              </div>

              {error ? (
                <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                  {error}
                </p>
              ) : null}

              <div className="mt-3 max-h-64 overflow-y-auto rounded-xl border border-slate-200/80 divide-y divide-slate-100">
                {loading ? (
                  <p className="px-4 py-6 text-center text-xs text-slate-500">Searching users…</p>
                ) : users.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-slate-500">
                    {query.trim() ? `No active users matching “${query.trim()}”.` : "No active user accounts found."}
                  </p>
                ) : (
                  users.map((user) => {
                    const isSelected = selected?.id === user.id;
                    const displayName = user.name?.trim() || user.email;
                    return (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => setSelected(user)}
                        className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition ${
                          isSelected
                            ? "bg-[#7157ed]/10 text-slate-900"
                            : "bg-white hover:bg-slate-50 text-slate-800"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
                            {user.profileImageUrl ? (
                              <img
                                src={user.profileImageUrl}
                                alt=""
                                className="size-8 rounded-full object-cover"
                              />
                            ) : (
                              <UserRound size={15} aria-hidden="true" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-slate-900">
                              {displayName}
                            </span>
                            <span className="block truncate text-xs text-slate-500">{user.email}</span>
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                          {roleLabel(user.role)}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              {selected ? (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/80 p-3.5">
                  <div className="flex items-start gap-2.5 text-xs leading-5 text-amber-950">
                    <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
                    <p>
                      You will be signed out of your Admin session and signed in as{" "}
                      <strong>{selected.name?.trim() || selected.email}</strong> ({selected.email}). To end this view,
                      sign out and log in as an administrator again.
                    </p>
                  </div>
                  <form
                    method="post"
                    action="/api/admin/view-as-user"
                    onSubmit={() => setSubmitting(true)}
                    className="mt-3 flex flex-wrap items-center justify-end gap-2"
                  >
                    <input type="hidden" name="userId" value={selected.id} />
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setSelected(null)}
                      className="inline-flex min-h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#6550d8] px-3.5 text-xs font-bold text-white transition hover:bg-[#5340bd] disabled:opacity-60"
                    >
                      <Eye size={14} aria-hidden="true" />
                      {submitting ? "Switching…" : `View as ${selected.name?.trim() || selected.email}`}
                      {!submitting ? <ArrowRight size={13} aria-hidden="true" /> : null}
                    </button>
                  </form>
                </div>
              ) : null}
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setSelected(null);
          setQuery("");
          setOpen(true);
        }}
        title="View as user"
        aria-label="View as user"
        className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-[#7157ed]/40 hover:bg-[#7157ed]/5 hover:text-[#5141a9]"
      >
        <Eye size={14} aria-hidden="true" />
        <span className="hidden sm:inline">View as user</span>
      </button>
      {modal}
    </>
  );
}
