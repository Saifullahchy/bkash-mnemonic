"use client";

import { SectionCard } from "@/components/ui/Card";
import { PageHeader } from "@/components/layout/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { ROLE_LABELS, useMeQuery } from "../api/authApi";
import { ChangePasswordForm } from "./ChangePasswordForm";

export function AccountScreen() {
  const { data: me } = useMeQuery();
  const toast = useToast();
  if (!me) return null;

  return (
    <>
      <PageHeader title="Your account" description="Your sign-in details for the admin panel." />
      <div className="flex max-w-[560px] flex-col gap-6">
        <SectionCard title={me.name} description={me.email}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-subtle">Role</dt>
            <dd className="text-ink font-medium">{ROLE_LABELS[me.role]}</dd>
            <dt className="text-subtle">Authenticator app</dt>
            <dd className="text-ink font-medium">{me.twoFactorEnabled ? "On" : "Not set up"}</dd>
          </dl>
        </SectionCard>
        <SectionCard
          title="Change password"
          description="You stay signed in here; every other device is signed out."
        >
          <ChangePasswordForm onChanged={() => toast.success("Password changed")} />
        </SectionCard>
      </div>
    </>
  );
}
