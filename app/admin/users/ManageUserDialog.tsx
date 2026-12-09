"use client";

import { useState, useTransition } from "react";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Save,
  Settings2,
  UserCog,
  UserX,
  UserCheck,
} from "lucide-react";
import { Role } from "@prisma/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
  DialogBody,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { resetUserPassword, setUserActive, updateUser } from "@/lib/actions";

export type ManagedUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  assignedEventCount: number;
};

type Message = { kind: "success" | "error"; text: string };
type Busy = "details" | "password" | "status" | null;

export function ManageUserDialog({
  user,
  isSelf,
}: {
  user: ManagedUser;
  isSelf: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState<Role>(user.role);
  const [newPassword, setNewPassword] = useState("");
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [isPending, startTransition] = useTransition();

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setName(user.name);
      setRole(user.role);
      setNewPassword("");
      setConfirmDeactivate(false);
      setMessage(null);
    }
  };

  const run = (
    which: Exclude<Busy, null>,
    task: () => Promise<{ ok: true } | { ok: false; error: string }>,
    successText: string,
    onSuccess?: () => void
  ) => {
    setMessage(null);
    setBusy(which);
    startTransition(async () => {
      const result = await task();
      if (result.ok) {
        setMessage({ kind: "success", text: successText });
        onSuccess?.();
      } else {
        setMessage({ kind: "error", text: result.error });
      }
      setBusy(null);
    });
  };

  const handleSaveDetails = (e: React.FormEvent) => {
    e.preventDefault();
    run(
      "details",
      () => updateUser({ id: user.id, name, role }),
      "Details saved."
    );
  };

  const handleResetPassword = (e: React.FormEvent) => {
    e.preventDefault();
    run(
      "password",
      () => resetUserPassword(user.id, newPassword),
      `Password reset. ${user.name} has been signed out everywhere.`,
      () => setNewPassword("")
    );
  };

  const handleToggleActive = () => {
    const nextActive = !user.active;
    run(
      "status",
      () => setUserActive(user.id, nextActive),
      nextActive ? "Account reactivated." : "Account deactivated.",
      () => setConfirmDeactivate(false)
    );
  };

  const detailsChanged = name.trim() !== user.name || role !== user.role;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={`Manage ${user.name}`}
          className="w-7 h-7 rounded-md text-text-muted hover:text-amber hover:bg-amber-subtle transition-all opacity-50 group-hover:opacity-100 flex items-center justify-center"
        >
          <Settings2 className="w-3.5 h-3.5" strokeWidth={2} />
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-md bg-amber-subtle border border-amber/30 flex items-center justify-center shrink-0 mt-0.5">
              <UserCog className="w-4 h-4 text-amber" strokeWidth={1.75} />
            </div>
            <div>
              <DialogTitle>Manage {user.name}</DialogTitle>
              <DialogDescription className="mt-1.5">
                {user.email}
                {isSelf && " · This is your account"}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <DialogBody className="space-y-6">
          {message && (
            <div
              className={
                message.kind === "success"
                  ? "flex items-start gap-2 px-3 py-2.5 rounded-md bg-green-profit-subtle border border-green-profit/30 text-green-profit"
                  : "flex items-start gap-2 px-3 py-2.5 rounded-md bg-red-expense-subtle border border-red-expense/30 text-red-expense"
              }
            >
              {message.kind === "success" ? (
                <CheckCircle2
                  className="w-3.5 h-3.5 shrink-0 mt-0.5"
                  strokeWidth={2}
                />
              ) : (
                <AlertCircle
                  className="w-3.5 h-3.5 shrink-0 mt-0.5"
                  strokeWidth={2}
                />
              )}
              <p className="text-xs font-sans leading-relaxed">
                {message.text}
              </p>
            </div>
          )}

          <form onSubmit={handleSaveDetails} className="space-y-4">
            <p className="text-[10px] font-sans uppercase tracking-widest text-text-muted">
              Details
            </p>
            <div className="space-y-2">
              <Label htmlFor="manage-name">Full Name</Label>
              <Input
                id="manage-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                disabled={isPending}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="manage-role">Role</Label>
              <Select
                value={role}
                onValueChange={(v) => setRole(v as Role)}
                disabled={isPending || isSelf}
              >
                <SelectTrigger id="manage-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ADMIN">Admin</SelectItem>
                  <SelectItem value="OFFICE">Office</SelectItem>
                  <SelectItem value="PHOTOGRAPHER">Photographer</SelectItem>
                </SelectContent>
              </Select>
              {isSelf && (
                <p className="text-[11px] font-sans text-text-muted">
                  You cannot change your own role.
                </p>
              )}
            </div>
            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                disabled={isPending || !detailsChanged || !name.trim()}
              >
                {busy === "details" ? (
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2} />
                ) : (
                  <Save className="w-4 h-4" strokeWidth={2} />
                )}
                {busy === "details" ? "Saving…" : "Save Changes"}
              </Button>
            </div>
          </form>

          {!isSelf && (
            <>
              <form
                onSubmit={handleResetPassword}
                className="space-y-3 pt-5 border-t border-border-subtle"
              >
                <p className="text-[10px] font-sans uppercase tracking-widest text-text-muted">
                  Reset Password
                </p>
                <div className="space-y-2">
                  <Label htmlFor="manage-password">New Password</Label>
                  <Input
                    id="manage-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={8}
                    maxLength={72}
                    required
                    disabled={isPending}
                  />
                  <p className="text-[11px] font-sans text-text-muted">
                    They are signed out everywhere and must sign in with this
                    password. Share it with them privately.
                  </p>
                </div>
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    size="sm"
                    variant="outline"
                    disabled={isPending || newPassword.length < 8}
                  >
                    {busy === "password" ? (
                      <Loader2
                        className="w-4 h-4 animate-spin"
                        strokeWidth={2}
                      />
                    ) : (
                      <KeyRound className="w-4 h-4" strokeWidth={2} />
                    )}
                    {busy === "password" ? "Resetting…" : "Reset Password"}
                  </Button>
                </div>
              </form>

              <div className="space-y-3 pt-5 border-t border-border-subtle">
                <p className="text-[10px] font-sans uppercase tracking-widest text-text-muted">
                  Account Status
                </p>
                <p className="text-xs font-sans text-text-secondary leading-relaxed">
                  {user.active
                    ? "Deactivating signs them out immediately and blocks sign-in. Their events and payment history are kept."
                    : "This account is deactivated and cannot sign in."}
                  {user.active &&
                    user.role === "PHOTOGRAPHER" &&
                    user.assignedEventCount > 0 &&
                    ` They have ${user.assignedEventCount} assigned event${user.assignedEventCount === 1 ? "" : "s"}.`}
                </p>
                <div className="flex justify-end gap-2">
                  {user.active && confirmDeactivate && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmDeactivate(false)}
                      disabled={isPending}
                    >
                      Keep Active
                    </Button>
                  )}
                  {user.active && !confirmDeactivate ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="text-red-expense hover:text-red-expense hover:border-red-expense/50"
                      onClick={() => setConfirmDeactivate(true)}
                      disabled={isPending}
                    >
                      <UserX className="w-4 h-4" strokeWidth={2} />
                      Deactivate
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant={user.active ? "destructive" : "outline"}
                      onClick={handleToggleActive}
                      disabled={isPending}
                    >
                      {busy === "status" ? (
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          strokeWidth={2}
                        />
                      ) : user.active ? (
                        <UserX className="w-4 h-4" strokeWidth={2} />
                      ) : (
                        <UserCheck className="w-4 h-4" strokeWidth={2} />
                      )}
                      {user.active ? "Confirm Deactivate" : "Reactivate"}
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogBody>

        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="ghost" size="sm">
              Close
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
