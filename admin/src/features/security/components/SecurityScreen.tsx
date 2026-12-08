"use client";

import { Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card, SectionCard } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Input";
import { Spinner } from "@/components/ui/Spinner";
import { useToast } from "@/components/ui/Toast";
import { Toggle } from "@/components/ui/Toggle";
import { isSuperAdmin, useMeQuery } from "@/features/auth/api/authApi";
import { getApiErrorMessage } from "@/lib/api/errors";
import { formatDateTime } from "@/lib/formatters";
import {
  useAddIpRuleMutation,
  useIpRulesQuery,
  useRemoveIpRuleMutation,
  useSetAllowlistMutation,
  type IpRule,
  type IpRuleKind,
} from "../api/securityApi";

function AddRuleForm({ kind, suggestion }: { kind: IpRuleKind; suggestion?: string }) {
  const [addRule, { isLoading }] = useAddIpRuleMutation();
  const [range, setRange] = useState("");
  const [note, setNote] = useState("");
  const toast = useToast();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await addRule({ kind, range: range.trim(), note: note.trim() });
    if ("error" in result) {
      toast.error(getApiErrorMessage(result.error));
      return;
    }
    setRange("");
    setNote("");
    toast.success(kind === "allow" ? "Address allowed" : "Address blocked");
  };

  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <Input
        value={range}
        onChange={(e) => setRange(e.target.value)}
        placeholder="203.0.113.7 or 203.0.113.0/24"
        aria-label="IP address or range"
        maxLength={64}
        boxClassName="h-10 w-[240px] font-mono"
      />
      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (e.g. Dhaka office)"
        aria-label="Note"
        maxLength={120}
        boxClassName="h-10 min-w-[180px] flex-1"
      />
      <Button type="submit" disabled={isLoading || !range.trim()}>
        {kind === "allow" ? "Allow" : "Block"}
      </Button>
      {suggestion && (
        <Button variant="secondary" onClick={() => setRange(suggestion)}>
          Use my address
        </Button>
      )}
    </form>
  );
}

function RuleList({
  rules,
  empty,
  onRemove,
}: {
  rules: IpRule[];
  empty: string;
  onRemove: (rule: IpRule) => void;
}) {
  if (rules.length === 0) return <p className="text-subtle mt-4 text-sm">{empty}</p>;
  return (
    <ul className="divide-line mt-4 flex flex-col divide-y">
      {rules.map((rule) => (
        <li key={rule.id} className="flex items-center justify-between gap-4 py-3">
          <span className="flex min-w-0 flex-col gap-0.5 leading-[normal]">
            <span className="text-ink font-mono text-[13px] font-semibold break-all">
              {rule.range}
              {rule.note && (
                <span className="text-muted ml-2 font-sans font-medium">{rule.note}</span>
              )}
            </span>
            <span className="text-subtle text-xs">
              Added by {rule.createdByName || "an admin"} · {formatDateTime(rule.createdAt)}
            </span>
          </span>
          <button
            type="button"
            aria-label={`Remove ${rule.range}`}
            onClick={() => onRemove(rule)}
            className="text-subtle grid size-8 shrink-0 place-items-center rounded-lg hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function SecurityScreen() {
  const { data: me } = useMeQuery();
  const allowed = isSuperAdmin(me?.role);
  const { data, isLoading, isError } = useIpRulesQuery(undefined, { skip: !allowed });
  const [removeRule, removing] = useRemoveIpRuleMutation();
  const [setAllowlist, switching] = useSetAllowlistMutation();
  const [toRemove, setToRemove] = useState<IpRule | null>(null);
  const [confirmOn, setConfirmOn] = useState(false);
  const toast = useToast();

  const header = (
    <PageHeader title="Security" description="Which networks can reach the admin panel at all." />
  );

  if (me && !allowed) {
    return (
      <>
        {header}
        <Card className="text-muted p-8 text-sm">Only super admins can change security rules.</Card>
      </>
    );
  }
  if (isLoading || !me) {
    return (
      <>
        {header}
        <Card className="grid place-items-center p-12">
          <Spinner className="size-6" label="Loading security rules" />
        </Card>
      </>
    );
  }
  if (isError || !data) {
    return (
      <>
        {header}
        <Card className="text-muted p-8 text-sm">
          Could not load the security rules. Refresh to try again.
        </Card>
      </>
    );
  }

  const allow = data.rules.filter((rule) => rule.kind === "allow");
  const block = data.rules.filter((rule) => rule.kind === "block");

  const switchAllowlist = async (enabled: boolean) => {
    setConfirmOn(false);
    const result = await setAllowlist(enabled);
    if ("error" in result) toast.error(getApiErrorMessage(result.error));
    else toast.success(enabled ? "Allowed list switched on" : "Allowed list switched off");
  };

  const confirmRemove = async () => {
    if (!toRemove) return;
    const result = await removeRule(toRemove.id);
    setToRemove(null);
    if ("error" in result) toast.error(getApiErrorMessage(result.error));
    else toast.success("Rule removed");
  };

  return (
    <>
      {header}
      <div className="flex max-w-[860px] flex-col gap-6">
        <Card className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-sm">
          <span className="text-muted">
            You are on{" "}
            <code className="text-ink font-mono font-semibold">{data.yourIp || "unknown"}</code>
          </span>
          <span
            className={
              data.yourIpAllowed
                ? "rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700"
                : "rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-bold text-zinc-600"
            }
          >
            {data.yourIpAllowed ? "On the allowed list" : "Not on the allowed list"}
          </span>
        </Card>

        <SectionCard
          title="Allowed list"
          description={
            data.allowlistEnabled
              ? "On: only these addresses can open the admin panel or sign in. Everyone else is refused."
              : "Off: the panel can be reached from anywhere. Switch on to limit it to these addresses."
          }
          aside={
            <Toggle
              label="Only allow listed addresses"
              checked={data.allowlistEnabled}
              disabled={switching.isLoading}
              onChange={(next) => (next ? setConfirmOn(true) : void switchAllowlist(false))}
            />
          }
        >
          <AddRuleForm
            kind="allow"
            suggestion={data.yourIpAllowed ? undefined : data.yourIp || undefined}
          />
          <RuleList
            rules={allow}
            empty="No addresses yet. Add your office or home address before switching the list on."
            onRemove={setToRemove}
          />
        </SectionCard>

        <SectionCard
          title="Blocked addresses"
          description="Always refused, whether or not the allowed list is on. You cannot block the address you are on."
        >
          <AddRuleForm kind="block" />
          <RuleList rules={block} empty="Nothing is blocked." onRemove={setToRemove} />
        </SectionCard>

        <p className="text-subtle text-xs leading-[18px]">
          Locked out because your address changed? Someone with server access can run{" "}
          <code className="font-mono">npm run admin:ip-reset</code> in the API to switch the allowed
          list off and clear blocked addresses.
        </p>
      </div>

      <ConfirmDialog
        open={confirmOn}
        title="Switch the allowed list on?"
        description={`From now on only the ${allow.length} listed address${allow.length === 1 ? "" : "es"} can reach the admin panel. Team members elsewhere are refused, including on mobile data. Your current address must be on the list.`}
        confirmLabel="Switch on"
        busy={switching.isLoading}
        onConfirm={() => void switchAllowlist(true)}
        onCancel={() => setConfirmOn(false)}
      />
      <ConfirmDialog
        open={toRemove !== null}
        title={`Remove ${toRemove?.range ?? ""}?`}
        description={
          toRemove?.kind === "allow"
            ? "While the allowed list is on, this address will no longer reach the admin panel."
            : "This address will be able to reach the admin panel again."
        }
        confirmLabel="Remove"
        destructive
        busy={removing.isLoading}
        onConfirm={() => void confirmRemove()}
        onCancel={() => setToRemove(null)}
      />
    </>
  );
}
