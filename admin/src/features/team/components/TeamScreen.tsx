"use client";

import { MoreHorizontal, Plus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field } from "@/components/ui/Field";
import { Input, Select } from "@/components/ui/Input";
import { Menu, type MenuItem } from "@/components/ui/Menu";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { isSuperAdmin, ROLE_LABELS, useMeQuery, type AdminRole } from "@/features/auth/api/authApi";
import { SignInPlaces } from "@/features/auth/components/SignInPlaces";
import { getApiErrorMessage } from "@/lib/api/errors";
import { cn } from "@/lib/cn";
import { openDialog } from "@/lib/dialog";
import { initials, timeAgo } from "@/lib/formatters";
import {
  useAddMemberMutation,
  useListTeamQuery,
  useMemberSignInPlacesQuery,
  useResetMemberPasswordMutation,
  useResetMemberTwoFactorMutation,
  useSignOutMemberMutation,
  useUpdateMemberMutation,
  type TeamMember,
} from "../api/teamApi";

const ROLES: AdminRole[] = ["super_admin", "admin", "support"];
const ROLE_HELP: Record<AdminRole, string> = {
  super_admin: "Everything, plus managing the team and reading everyone's activity.",
  admin: "Can create and change campaigns, content and settings.",
  support: "Can look at everything but change nothing.",
};

function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) openDialog(dialog);
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={title}
      className="m-auto w-[calc(100%-2rem)] max-w-lg overflow-visible rounded-2xl bg-white p-0 shadow-xl"
    >
      {open && (
        <div className="p-6">
          <h2 className="text-ink mb-4 text-lg font-bold">{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  );
}

function Badge({
  tone,
  children,
}: {
  tone: "green" | "grey" | "amber" | "red" | "pink";
  children: ReactNode;
}) {
  const tones = {
    green: "bg-emerald-50 text-emerald-700",
    grey: "bg-zinc-100 text-zinc-600",
    amber: "bg-amber-50 text-amber-700",
    red: "bg-red-50 text-red-700",
    pink: "bg-[#fce7f0] text-[#b70d57]",
  };
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-[11px] leading-[normal] font-bold whitespace-nowrap",
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}

/** The temporary password, shown once after adding a member or resetting a password. */
function PasswordReveal({
  member,
  password,
  onClose,
}: {
  member: TeamMember;
  password: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted text-sm">
        Give this temporary password to <strong className="text-ink">{member.name}</strong> (
        {member.email}) in person or over a private channel. It is shown only now. They will be
        asked to set up an authenticator app and choose their own password when they sign in.
      </p>
      <div className="border-line bg-canvas flex items-center justify-between gap-3 rounded-xl border px-4 py-3">
        <code className="text-ink font-mono text-base tracking-wider select-all">{password}</code>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void navigator.clipboard.writeText(password).then(() => setCopied(true))}
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <Button onClick={onClose} className="self-end">
        Done
      </Button>
    </div>
  );
}

function AddMemberForm({
  onAdded,
  onCancel,
}: {
  onAdded: (member: TeamMember, password: string) => void;
  onCancel: () => void;
}) {
  const [addMember, { isLoading }] = useAddMemberMutation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AdminRole>("support");
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await addMember({ name: name.trim(), email: email.trim(), role });
    if ("error" in result) {
      setError(getApiErrorMessage(result.error));
      return;
    }
    onAdded(result.data.member, result.data.temporaryPassword);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Name" htmlFor="member-name" required>
        <Input
          id="member-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          required
        />
      </Field>
      <Field label="Email" htmlFor="member-email" required>
        <Input
          id="member-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          maxLength={120}
          autoComplete="off"
          required
        />
      </Field>
      <Field label="Role" htmlFor="member-role" hint={ROLE_HELP[role]}>
        <Select
          id="member-role"
          value={role}
          onChange={(e) => setRole(e.target.value as AdminRole)}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </Select>
      </Field>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}
      <div className="mt-2 flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={isLoading}>
          Cancel
        </Button>
        <Button type="submit" disabled={isLoading || !name.trim() || !email.trim()}>
          {isLoading ? "Adding…" : "Add member"}
        </Button>
      </div>
    </form>
  );
}

function MemberSignIns({ member, onClose }: { member: TeamMember; onClose: () => void }) {
  const { data, isLoading } = useMemberSignInPlacesQuery(member.id, {
    refetchOnMountOrArgChange: true,
  });
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted text-sm">
        Networks {member.name} has signed in from, most recent first.
      </p>
      <div className="scrollbar-pink max-h-[50vh] overflow-y-auto">
        <SignInPlaces places={data} loading={isLoading} />
      </div>
      <Button variant="secondary" onClick={onClose} className="self-end">
        Close
      </Button>
    </div>
  );
}

type Pending =
  | { kind: "role"; member: TeamMember; role: AdminRole }
  | { kind: "access"; member: TeamMember }
  | { kind: "password"; member: TeamMember }
  | { kind: "twoFactor"; member: TeamMember }
  | { kind: "signOut"; member: TeamMember };

function confirmText(p: Pending): {
  title: string;
  description: string;
  label: string;
  destructive?: boolean;
} {
  const { name } = p.member;
  switch (p.kind) {
    case "role":
      return {
        title: `Make ${name} ${ROLE_LABELS[p.role].toLowerCase()}?`,
        description: `${ROLE_HELP[p.role]} They are signed out and the new role applies when they sign back in.`,
        label: "Change role",
      };
    case "access":
      return p.member.isActive
        ? {
            title: `Switch off ${name}'s access?`,
            description:
              "They are signed out now and cannot sign in until you switch them back on.",
            label: "Switch off",
            destructive: true,
          }
        : {
            title: `Switch ${name}'s access back on?`,
            description: "They can sign in again with their existing password and authenticator.",
            label: "Switch on",
          };
    case "password":
      return {
        title: `Reset ${name}'s password?`,
        description:
          "Their current password stops working and they are signed out. You get a temporary password to pass on.",
        label: "Reset password",
        destructive: true,
      };
    case "twoFactor":
      return {
        title: `Reset ${name}'s authenticator?`,
        description:
          "Use this when they lost their phone. They are signed out and set up a new authenticator at next sign-in.",
        label: "Reset authenticator",
        destructive: true,
      };
    case "signOut":
      return {
        title: `Sign ${name} out everywhere?`,
        description: "Every device they are signed in on is signed out. They can sign in again.",
        label: "Sign out",
      };
  }
}

export function TeamScreen() {
  const { data: me } = useMeQuery();
  const allowed = isSuperAdmin(me?.role);
  const { data: team, isLoading, isError } = useListTeamQuery(undefined, { skip: !allowed });
  const [updateMember, updating] = useUpdateMemberMutation();
  const [resetPassword, resettingPassword] = useResetMemberPasswordMutation();
  const [resetTwoFactor, resettingTwoFactor] = useResetMemberTwoFactorMutation();
  const [signOutMember, signingOut] = useSignOutMemberMutation();
  const toast = useToast();

  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [history, setHistory] = useState<TeamMember | null>(null);
  const [reveal, setReveal] = useState<{ member: TeamMember; password: string } | null>(null);
  const busy =
    updating.isLoading ||
    resettingPassword.isLoading ||
    resettingTwoFactor.isLoading ||
    signingOut.isLoading;

  if (me && !allowed) {
    return (
      <>
        <PageHeader title="Team" description="Who can sign in to the admin panel." />
        <Card className="text-muted p-8 text-sm">Only super admins can manage the team.</Card>
      </>
    );
  }

  const run = async () => {
    if (!pending) return;
    const { member } = pending;
    let result;
    if (pending.kind === "role") result = await updateMember({ id: member.id, role: pending.role });
    else if (pending.kind === "access")
      result = await updateMember({ id: member.id, isActive: !member.isActive });
    else if (pending.kind === "password") result = await resetPassword(member.id);
    else if (pending.kind === "twoFactor") result = await resetTwoFactor(member.id);
    else result = await signOutMember(member.id);

    setPending(null);
    if ("error" in result) {
      toast.error(getApiErrorMessage(result.error));
      return;
    }
    if (pending.kind === "password" && "temporaryPassword" in result.data) {
      setReveal({ member: result.data.member, password: result.data.temporaryPassword });
    } else toast.success(`${member.name} updated`);
  };

  const actionsFor = (member: TeamMember): MenuItem[] => {
    const self = member.id === me?.id;
    return [
      ...ROLES.filter((role) => role !== member.role).map((role) => ({
        label: `Make ${ROLE_LABELS[role].toLowerCase()}`,
        onSelect: () => setPending({ kind: "role", member, role }),
        disabled: self,
      })),
      {
        label: "Reset password",
        onSelect: () => setPending({ kind: "password", member }),
        disabled: self,
      },
      {
        label: "Reset authenticator",
        onSelect: () => setPending({ kind: "twoFactor", member }),
        disabled: self || !member.twoFactorEnabled,
      },
      { label: "Sign-in history", onSelect: () => setHistory(member) },
      { label: "Sign out everywhere", onSelect: () => setPending({ kind: "signOut", member }) },
      {
        label: member.isActive ? "Switch off access" : "Switch on access",
        onSelect: () => setPending({ kind: "access", member }),
        destructive: member.isActive,
        disabled: self,
      },
    ];
  };

  const confirm = pending ? confirmText(pending) : null;

  return (
    <>
      <PageHeader
        title="Team"
        description="Who can sign in to the admin panel, and what they can do."
        actions={
          <Button size="lg" onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden /> Add member
          </Button>
        }
      />

      <Card className="overflow-visible">
        {isLoading ? (
          <div className="grid place-items-center p-12">
            <Spinner className="size-6" label="Loading the team" />
          </div>
        ) : isError || !team ? (
          <p className="text-muted p-8 text-sm">Could not load the team. Refresh to try again.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-line text-subtle border-b text-[11px] font-bold tracking-[0.6px] uppercase">
                <th className="px-6 py-3.5">Member</th>
                <th className="px-4 py-3.5">Role</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Authenticator</th>
                <th className="px-4 py-3.5">Last sign-in</th>
                <th className="w-14 px-4 py-3.5" />
              </tr>
            </thead>
            <tbody>
              {team.map((member) => (
                <tr
                  key={member.id}
                  className={cn(
                    "border-line border-b last:border-0",
                    !member.isActive && "opacity-60",
                  )}
                >
                  <td className="px-6 py-3.5">
                    <div className="flex items-center gap-3">
                      <span className="bg-canvas text-muted grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold">
                        {initials(member.name)}
                      </span>
                      <span className="flex min-w-0 flex-col leading-[normal]">
                        <span className="text-ink truncate font-semibold">
                          {member.name}
                          {member.id === me?.id && (
                            <span className="text-subtle ml-1.5 text-xs font-medium">(you)</span>
                          )}
                        </span>
                        <span className="text-subtle truncate text-xs">{member.email}</span>
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge tone={member.role === "super_admin" ? "pink" : "grey"}>
                      {ROLE_LABELS[member.role]}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap gap-1">
                      {!member.isActive ? (
                        <Badge tone="red">Switched off</Badge>
                      ) : member.lockedUntil ? (
                        <Badge tone="amber">Locked</Badge>
                      ) : (
                        <Badge tone="green">Active</Badge>
                      )}
                      {member.mustChangePassword && <Badge tone="amber">Temporary password</Badge>}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    {member.twoFactorEnabled ? (
                      <Badge tone="green">On</Badge>
                    ) : (
                      <Badge tone="amber">Not set up</Badge>
                    )}
                  </td>
                  <td className="text-muted px-4 py-3.5 whitespace-nowrap">
                    {member.lastLoginAt ? timeAgo(member.lastLoginAt) : "Never"}
                  </td>
                  <td className="px-4 py-3.5">
                    <Menu
                      label={`Actions for ${member.name}`}
                      trigger={<MoreHorizontal className="size-4" aria-hidden />}
                      triggerClassName="text-subtle hover:text-ink grid size-8 place-items-center rounded-lg hover:bg-zinc-100"
                      items={actionsFor(member)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Modal open={adding} title="Add a team member" onClose={() => setAdding(false)}>
        <AddMemberForm
          onCancel={() => setAdding(false)}
          onAdded={(member, password) => {
            setAdding(false);
            setReveal({ member, password });
          }}
        />
      </Modal>

      <Modal open={reveal !== null} title="Temporary password" onClose={() => setReveal(null)}>
        {reveal && (
          <PasswordReveal
            member={reveal.member}
            password={reveal.password}
            onClose={() => setReveal(null)}
          />
        )}
      </Modal>

      <Modal
        open={history !== null}
        title={history ? `${history.name}: sign-in history` : ""}
        onClose={() => setHistory(null)}
      >
        {history && <MemberSignIns member={history} onClose={() => setHistory(null)} />}
      </Modal>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ""}
        description={confirm?.description ?? ""}
        confirmLabel={confirm?.label ?? ""}
        destructive={confirm?.destructive}
        busy={busy}
        onConfirm={run}
        onCancel={() => setPending(null)}
      />
    </>
  );
}
