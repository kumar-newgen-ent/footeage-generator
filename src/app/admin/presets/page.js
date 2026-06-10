"use client";

import { useEffect, useState } from "react";
import { Admin } from "@/lib/apiClient";
import { Button } from "@/components/ui/Button";
import { RoleBadge } from "@/components/ui/Badge";
import { Spinner } from "@/components/ui/Spinner";

// Hidden internal page — intentionally not linked anywhere in the app.
// Reachable only by typing /admin/presets. Lets staff paste UploadThing image
// URLs for each preset character; Save writes them back to
// src/config/presetCharacters.js.
export default function AdminPresetsPage() {
  const [presets, setPresets] = useState([]);
  const [urls, setUrls] = useState({}); // id -> url string
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let mounted = true;
    Admin.presets
      .list()
      .then((data) => {
        if (!mounted) return;
        setPresets(data);
        setUrls(Object.fromEntries(data.map((p) => [p.id, p.imageUrl || ""])));
      })
      .catch((e) => setMessage({ type: "error", text: e.message }))
      .finally(() => mounted && setLoading(false));
    return () => {
      mounted = false;
    };
  }, []);

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const updated = await Admin.presets.save(urls);
      setPresets(updated);
      setMessage({ type: "ok", text: "Saved to presetCharacters.js" });
    } catch (e) {
      setMessage({ type: "error", text: e.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-6 py-10">
      <h1 className="text-lg font-semibold text-slate-100">
        Preset Character Images
      </h1>
      <p className="mt-1 text-sm text-slate-400">
        Internal tool. Paste an UploadThing image URL for each preset, then Save.
        URLs are written back to the config file and appear in the app
        automatically.
      </p>

      {loading ? (
        <div className="mt-10 flex items-center gap-2 text-slate-400">
          <Spinner size={18} className="text-teal-400" /> Loading presets…
        </div>
      ) : (
        <>
          <div className="mt-6 space-y-2">
            {presets.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-3 rounded-xl border border-navy-700 bg-navy-850/60 p-3"
              >
                {/* Image preview once a URL is present */}
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border border-navy-700 bg-navy-800">
                  {urls[p.id] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={urls[p.id]}
                      alt={p.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[10px] text-slate-600">
                      no image
                    </div>
                  )}
                </div>

                <div className="w-40 shrink-0">
                  <p className="truncate text-sm font-medium text-slate-100">
                    {p.name}
                  </p>
                  <div className="mt-1">
                    <RoleBadge role={p.role} />
                  </div>
                </div>

                <input
                  className="input-base flex-1"
                  placeholder="https://utfs.io/f/…"
                  value={urls[p.id] ?? ""}
                  onChange={(e) =>
                    setUrls((u) => ({ ...u, [p.id]: e.target.value }))
                  }
                />
              </div>
            ))}
          </div>

          <div className="mt-6 flex items-center gap-3">
            <Button onClick={save} loading={saving}>
              Save
            </Button>
            {message && (
              <span
                className={`text-sm ${
                  message.type === "error" ? "text-rose-400" : "text-teal-400"
                }`}
              >
                {message.text}
              </span>
            )}
          </div>
        </>
      )}
    </main>
  );
}
