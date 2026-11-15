"use client";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, TextField } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/misc";
import { useAction } from "@/lib/use-action";
import { cn } from "@/lib/cn";
import { saveTransporter } from "../actions";

interface Row {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  gstin: string | null;
  defaultVehicleNo: string | null;
  isActive: boolean;
  trips: number;
}

export function TransportersManager({ rows }: { rows: Row[] }) {
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const { run, pending, errors } = useAction(saveTransporter);
  const t = editing === "new" ? null : editing;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const v = (k: string) => String(fd.get(k) ?? "").trim();
    const r = await run(
      {
        id: t?.id,
        name: v("name"),
        contactName: v("contactName") || undefined,
        phone: v("phone") || undefined,
        gstin: v("gstin") || undefined,
        defaultVehicleNo: v("defaultVehicleNo") || undefined,
        isActive: fd.get("isActive") === "on",
      },
      { success: t ? "Transporter saved" : "Transporter added" },
    );
    if (r.ok) setEditing(null);
  }

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setEditing("new")}>
          <Plus className="size-4" /> Add transporter
        </Button>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-lg border border-line bg-paper">
          <EmptyState title="No transporters yet" body="Add the carriers you use so you can record dispatches." />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-paper">
          <table className="table">
            <thead>
              <tr>
                <th className="!pl-5">Transporter</th>
                <th>Contact</th>
                <th>GSTIN</th>
                <th>Usual vehicle</th>
                <th className="num">Trips</th>
                <th>Status</th>
                <th className="!pr-5" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={cn(!r.isActive && "opacity-60")}>
                  <td className="!pl-5 font-medium">{r.name}</td>
                  <td>
                    {r.contactName ?? <span className="text-ink-4">Not set</span>}
                    {r.phone ? <span className="block text-[12.5px] text-ink-3">{r.phone}</span> : null}
                  </td>
                  <td className="text-ink-2">{r.gstin ?? "-"}</td>
                  <td className="tnum">{r.defaultVehicleNo ?? "-"}</td>
                  <td className="num">{r.trips}</td>
                  <td>
                    <span className={cn("rounded-full px-2.5 py-0.5 text-[12.5px] font-medium", r.isActive ? "bg-leaf-50 text-leaf" : "bg-flour text-ink-3")}>
                      {r.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="!pr-5 text-right">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={t ? `Edit ${t.name}` : "Add a transporter"}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" form="transporter-form" pending={pending}>
              Save
            </Button>
          </>
        }
      >
        <form id="transporter-form" key={t?.id ?? "new"} onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <TextField label="Name" name="name" defaultValue={t?.name} required errors={errors} className="sm:col-span-2" />
          <TextField label="Contact person" name="contactName" defaultValue={t?.contactName ?? ""} errors={errors} />
          <TextField label="Phone" name="phone" defaultValue={t?.phone ?? ""} errors={errors} />
          <TextField label="GSTIN" name="gstin" defaultValue={t?.gstin ?? ""} maxLength={15} className="uppercase" errors={errors} />
          <TextField label="Usual vehicle number" name="defaultVehicleNo" defaultValue={t?.defaultVehicleNo ?? ""} className="uppercase" errors={errors} hint="Prefilled when dispatching." />
          <Checkbox name="isActive" defaultChecked={t?.isActive ?? true} label="Active" description="Inactive transporters can't be picked for new dispatches." className="sm:col-span-2" />
        </form>
      </Dialog>
    </>
  );
}
