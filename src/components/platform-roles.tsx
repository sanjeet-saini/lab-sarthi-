"use client";
import { useState } from "react";
import { Actions, Modal, Notice, SearchSelect } from "./ui";
import { builtinGrants, permissionGroups } from "@/lib/platform-permissions";
export type RoleRow = {
  id: string;
  name: string;
  description: string;
  permissions: string[];
};
const builtins = Object.entries(builtinGrants).map(([id, p]) => ({
  id,
  name: { super_admin: "Super Admin", admin: "Admin", reseller: "Reseller" }[
    id
  ]!,
  permissions: [...p],
  description: "Built-in role",
}));
export function PlatformRoles({ roles }: { roles: RoleRow[] }) {
  const [draft, set] = useState<RoleRow | null>(null),
    [remove, setRemove] = useState(false),
    [reassign, setReassign] = useState(""),
    [copy, setCopy] = useState(""),
    [notice, msg] = useState("");
  const all = [...builtins, ...roles];
  function edit(r: RoleRow, del = false) {
    set(r);
    setRemove(del);
    setReassign("");
    setCopy("");
    msg("");
  }
  async function save() {
    const response = await fetch("/api/admin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...draft,
        action: "platform-role",
        remove,
        reassign,
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      msg(result.error);
      return;
    }
    location.reload();
  }
  return (
    <section className="panel">
      <h2>Platform roles</h2>
      <button
        onClick={() =>
          edit({ id: "", name: "", description: "", permissions: [] })
        }
      >
        Create role
      </button>
      {all.map((r) => (
        <div className="inbox-row" key={r.id}>
          <div>
            <strong>{r.name}</strong>
            <p>{r.description}</p>
          </div>
          {!builtinGrants[r.id] && (
            <Actions
              items={[
                { label: "Edit", onClick: () => edit(r) },
                { label: "Delete", onClick: () => edit(r, true) },
              ]}
            />
          )}
        </div>
      ))}
      {draft && (
        <Modal
          title={
            remove ? "Delete role" : draft.id ? "Edit role" : "Create role"
          }
          onClose={() => set(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Notice message={notice} />
            {remove ? (
              <SearchSelect
                label="Reassign users to"
                value={reassign}
                options={[
                  { id: "", name: "Only delete if unused" },
                  ...all.filter(
                    (r) =>
                      r.id !== draft.id &&
                      !["reseller", "super_admin"].includes(r.id),
                  ),
                ]}
                onChange={setReassign}
              />
            ) : (
              <>
                <label>
                  Name
                  <input
                    required
                    maxLength={160}
                    value={draft.name}
                    onChange={(e) => set({ ...draft, name: e.target.value })}
                  />
                </label>
                <label>
                  Description
                  <textarea
                    maxLength={1000}
                    value={draft.description}
                    onChange={(e) =>
                      set({ ...draft, description: e.target.value })
                    }
                  />
                </label>
                <SearchSelect
                  label="Copy from role"
                  value={copy}
                  options={all}
                  onChange={(id) => {
                    setCopy(id);
                    set({
                      ...draft,
                      permissions: [
                        ...(all.find((r) => r.id === id)?.permissions ?? []),
                      ],
                    });
                  }}
                />
                {Object.entries(permissionGroups).map(([area, perms]) => (
                  <fieldset key={area}>
                    <legend>{area}</legend>
                    {perms.map((p) => (
                      <label
                        key={p}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          minHeight: 44,
                          gap: 8,
                        }}
                      >
                        <input
                          type="checkbox"
                          style={{ width: "auto" }}
                          checked={draft.permissions.includes(p)}
                          onChange={(e) =>
                            set({
                              ...draft,
                              permissions: e.target.checked
                                ? [...draft.permissions, p]
                                : draft.permissions.filter((v) => v !== p),
                            })
                          }
                        />
                        {p}
                      </label>
                    ))}
                  </fieldset>
                ))}
              </>
            )}
            <button type="submit">{remove ? "Delete" : "Save"}</button>
            <button type="button" onClick={() => set(null)}>
              Cancel
            </button>
          </form>
        </Modal>
      )}
    </section>
  );
}
