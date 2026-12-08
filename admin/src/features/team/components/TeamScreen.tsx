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

const PASSWORD_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

/** 16 random characters in four groups; no look-alike letters (0/O, 1/l/I). */
function generatePassword(): string {
  // Values 0..215 map evenly onto the 54-letter alphabet; the rest are skipped.
  const picked: string[] = [];
  while (picked.length < 16) {
    for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
      if (byte < 216 && picked.length < 16) picked.push(PASSWORD_ALPHABET[byte % 54]!);
    }
  }
  return [0, 4, 8, 12].map((start) => picked.slice(start, start + 4).join("")).join("-");
}

/** Password chosen by the super admin, with a generator and the "must change" option. */
function PasswordFields({
  password,
  onPassword,
  requireChange,
  onRequireChange,
}: {
  password: string;
  onPassword: (value: string) => void;
  requireChange: boolean;
  onRequireChange: (value: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <Field
        label="Password"
        htmlFor="member-password"
        required
        hint="At least 12 characters. Pass it on privately; it is not shown again after you save."
        error={
          password.length > 0 && password.length < 12 ? "Use at least 12 characters" : undefined
        }
        aside={
          <span className="flex gap-3">
            <button
              type="button"
              className="text-xs font-semibold text-[#e2136e] hover:underline"
              onClick={() => {
                onPassword(generatePassword());
                setCopied(false);
              }}
            >
              Generate
            </button>
            <button
              type="button"
              disabled={!password}
              className="text-xs font-semibold text-[#e2136e] hover:underline disabled:opacity-40"
              onClick={() =>
                void navigator.clipboard.writeText(password).then(() => setCopied(true))
              }
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </span>
        }
      >
        <Input
          id="member-password"
          value={password}
          onChange={(e) => {
            onPassword(e.target.value);
            setCopied(false);
          }}
          maxLength={200}
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
          required
        />
      </Field>
      <label className="text-muted flex cursor-pointer items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          checked={requireChange}
          onChange={(e) => onRequireChange(e.target.checked)}
          className="size-4 accent-[#e2136e]"
        />
        Ask them to choose their own password at first sign-in
      </label>
    </>
  );
}

function AddMemberForm({
  onAdded,
  onCancel,
}: {
  onAdded: (member: TeamMember) => void;
  onCancel: () => void;
}) {
  const [addMember, { isLoading }] = useAddMemberMutation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AdminRole>("support");
  const [password, setPassword] = useState("");
  const [requireChange, setRequireChange] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await addMember({
      name: name.trim(),
      email: email.trim(),
      role,
      password,
      requireChange,
    });
    if ("error" in result) {
      setError(getApiErrorMessage(result.error));
      return;
    }
    onAdded(result.data);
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
      <PasswordFields
        password={password}
        onPassword={setPassword}
        requireChange={requireChange}
        onRequireChange={setRequireChange}
      />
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
        <Button
          type="submit"
          disabled={isLoading || !name.trim() || !email.trim() || password.length < 12}
        >
          {isLoading ? "Creating…" : "Create member"}
        </Button>
      </div>
    </form>
  );
}

function ResetPasswordForm({
  member,
  onDone,
}: {
  member: TeamMember;
  onDone: (saved: boolean) => void;
}) {
  const [resetPassword, { isLoading }] = useResetMemberPasswordMutation();
  const [password, setPassword] = useState("");
  const [requireChange, setRequireChange] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await resetPassword({ id: member.id, password, requireChange });
    if ("error" in result) {
      setError(getApiErrorMessage(result.error));
      return;
    }
    onDone(true);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <p className="text-muted text-sm">
        {member.name}&apos;s current password stops working and they are signed out everywhere.
      </p>
      <PasswordFields
        password={password}
        onPassword={setPassword}
        requireChange={requireChange}
        onRequireChange={setRequireChange}
      />
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}
      <div className="mt-2 flex justify-end gap-2">
        <Button variant="secondary" onClick={() => onDone(false)} disabled={isLoading}>
          Cancel
        </Button>
        <Button type="submit" variant="danger" disabled={isLoading || password.length < 12}>
          {isLoading ? "Saving…" : "Set new password"}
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
  const [resetTwoFactor, resettingTwoFactor] = useResetMemberTwoFactorMutation();
  const [signOutMember, signingOut] = useSignOutMemberMutation();
  const toast = useToast();

  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [history, setHistory] = useState<TeamMember | null>(null);
  const [passwordFor, setPasswordFor] = useState<TeamMember | null>(null);
  const busy = updating.isLoading || resettingTwoFactor.isLoading || signingOut.isLoading;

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
    else if (pending.kind === "twoFactor") result = await resetTwoFactor(member.id);
    else result = await signOutMember(member.id);

    setPending(null);
    if ("error" in result) {
      toast.error(getApiErrorMessage(result.error));
      return;
    }
    toast.success(`${member.name} updated`);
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
        onSelect: () => setPasswordFor(member),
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
                      {member.mustChangePassword && (
                        <Badge tone="amber">Must change password</Badge>
                      )}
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
          onAdded={(member) => {
            setAdding(false);
            toast.success(`${member.name} can now sign in`);
          }}
        />
      </Modal>

      <Modal
        open={passwordFor !== null}
        title={passwordFor ? `Reset ${passwordFor.name}'s password` : ""}
        onClose={() => setPasswordFor(null)}
      >
        {passwordFor && (
          <ResetPasswordForm
            member={passwordFor}
            onDone={(saved) => {
              if (saved) toast.success(`${passwordFor.name}'s password was changed`);
              setPasswordFor(null);
            }}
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
