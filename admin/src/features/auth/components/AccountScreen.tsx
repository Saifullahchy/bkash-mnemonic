"use client";

import { SectionCard } from "@/components/ui/Card";
import { PageHeader } from "@/components/layout/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { ROLE_LABELS, useMeQuery, useMySignInPlacesQuery } from "../api/authApi";
import { SignInPlaces } from "./SignInPlaces";
import { ChangePasswordForm } from "./ChangePasswordForm";

export function AccountScreen() {
  const { data: me } = useMeQuery();
  const toast = useToast();
  const places = useMySignInPlacesQuery(undefined, { refetchOnMountOrArgChange: true });
  if (!me) return null;

  return (
    <>
      <PageHeader title="Your account" description="Your sign-in details for the admin panel." />
      <div className="flex max-w-[720px] flex-col gap-6">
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
        <SectionCard
          title="Where you've signed in"
          description="Networks this account has signed in from. If one is not yours, change your password."
        >
          <SignInPlaces places={places.data} loading={places.isLoading} />
        </SectionCard>
      </div>
    </>
  );
}
