"use client";
import { UserPlus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/field";
import { useAction } from "@/lib/use-action";
import { addStaff, setStaffActive } from "../actions";

export function AddStaff() {
  const [open, setOpen] = useState(false);
  const { run, pending, errors } = useAction(addStaff);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <UserPlus className="size-4" /> Add staff
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Add a staff member"
        description="Share the password with them in person; they can change it through a reset."
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="staff-form" pending={pending}>
              Add staff member
            </Button>
          </>
        }
      >
        <form
          id="staff-form"
          className="grid gap-4"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const r = await run(
              { name: String(fd.get("name") ?? ""), email: String(fd.get("email") ?? ""), password: String(fd.get("password") ?? "") },
              { success: "Staff member added" },
            );
            if (r.ok) setOpen(false);
          }}
        >
          <TextField label="Name" name="name" required errors={errors} />
          <TextField label="Email" name="email" type="email" required errors={errors} />
          <TextField label="Temporary password" name="password" type="password" autoComplete="new-password" required errors={errors} hint="At least 8 characters, with a letter and a number." />
        </form>
      </Dialog>
    </>
  );
}

export function StaffToggle({ userId, active }: { userId: string; active: boolean }) {
  const { run, pending } = useAction(setStaffActive);
  return (
    <Button size="sm" variant={active ? "ghost" : "secondary"} pending={pending} onClick={() => run({ userId, active: !active }, { success: active ? "Access removed" : "Access restored" })}>
      {active ? "Remove access" : "Restore access"}
    </Button>
  );
}
