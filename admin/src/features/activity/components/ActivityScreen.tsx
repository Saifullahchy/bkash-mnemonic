"use client";

import { useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { Pagination } from "@/components/ui/Pagination";
import { Spinner } from "@/components/ui/Spinner";
import { isSuperAdmin, useMeQuery } from "@/features/auth/api/authApi";
import { describeDevice } from "@/features/auth/components/SignInPlaces";
import { useListTeamQuery } from "@/features/team/api/teamApi";
import { cn } from "@/lib/cn";
import { formatDateTime, timeAgo } from "@/lib/formatters";
import { useActivityQuery, type ActivityFilter } from "../api/activityApi";
import { AREAS, describeAction, describeReason } from "../describe";

const PAGE_SIZE = 50;

interface Filters {
  adminId: string;
  area: string;
  outcome: "" | "success" | "failure";
  ip: string;
  from: string;
  to: string;
}
const NO_FILTERS: Filters = { adminId: "", area: "", outcome: "", ip: "", from: "", to: "" };

/** A day picked in the browser ("2026-12-08") as the start or end of that local day. */
function dayBoundary(day: string, end: boolean): string | undefined {
  if (!day) return undefined;
  const date = new Date(`${day}T${end ? "23:59:59.999" : "00:00:00"}`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function ActivityScreen() {
  const { data: me } = useMeQuery();
  const everyone = isSuperAdmin(me?.role);
  const { data: team } = useListTeamQuery(undefined, { skip: !everyone });
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [ipDraft, setIpDraft] = useState("");
  const [page, setPage] = useState(1);

  const query: ActivityFilter = {
    page,
    limit: PAGE_SIZE,
    adminId: filters.adminId || undefined,
    area: filters.area || undefined,
    outcome: filters.outcome || undefined,
    ip: filters.ip || undefined,
    from: dayBoundary(filters.from, false),
    to: dayBoundary(filters.to, true),
  };
  const { data, isLoading, isFetching, isError } = useActivityQuery(query, {
    skip: !me,
    refetchOnMountOrArgChange: true,
  });

  const change = (patch: Partial<Filters>) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  };
  const filtered = Object.values(filters).some(Boolean);
  const pageCount = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="Activity Log"
        description={
          everyone
            ? "Every sign-in and every change made in the admin panel, by anyone on the team."
            : "Your own sign-ins and the changes you made in the admin panel."
        }
      />

      <Card className="mb-4 flex flex-wrap items-end gap-3 overflow-visible p-4">
        {everyone && (
          <label className="flex flex-col gap-1.5">
            <span className="text-subtle text-xs font-semibold">Member</span>
            <Select
              value={filters.adminId}
              onChange={(e) => change({ adminId: e.target.value })}
              boxClassName="h-10 w-[190px]"
            >
              <option value="">Everyone</option>
              {(team ?? []).map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </Select>
          </label>
        )}
        <label className="flex flex-col gap-1.5">
          <span className="text-subtle text-xs font-semibold">Area</span>
          <Select
            value={filters.area}
            onChange={(e) => change({ area: e.target.value })}
            boxClassName="h-10 w-[190px]"
          >
            <option value="">All activity</option>
            {AREAS.map((area) => (
              <option key={area.value} value={area.value}>
                {area.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-subtle text-xs font-semibold">Result</span>
          <Select
            value={filters.outcome}
            onChange={(e) => change({ outcome: e.target.value as Filters["outcome"] })}
            boxClassName="h-10 w-[130px]"
          >
            <option value="">Any</option>
            <option value="success">Succeeded</option>
            <option value="failure">Failed</option>
          </Select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-subtle text-xs font-semibold">From</span>
          <Input
            type="date"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(e) => change({ from: e.target.value })}
            boxClassName="h-10 w-[150px]"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-subtle text-xs font-semibold">To</span>
          <Input
            type="date"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(e) => change({ to: e.target.value })}
            boxClassName="h-10 w-[150px]"
          />
        </label>
        <form
          className="flex flex-col gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            change({ ip: ipDraft.trim() });
          }}
        >
          <label htmlFor="activity-ip" className="text-subtle text-xs font-semibold">
            IP address
          </label>
          <Input
            id="activity-ip"
            value={ipDraft}
            onChange={(e) => setIpDraft(e.target.value)}
            onBlur={() => ipDraft.trim() !== filters.ip && change({ ip: ipDraft.trim() })}
            placeholder="Exact address"
            maxLength={64}
            boxClassName="h-10 w-[160px] font-mono"
          />
        </form>
        {filtered && (
          <Button
            variant="ghost"
            onClick={() => {
              setFilters(NO_FILTERS);
              setIpDraft("");
              setPage(1);
            }}
          >
            Clear
          </Button>
        )}
      </Card>

      <Card className="overflow-hidden">
        {isLoading || !me ? (
          <div className="grid place-items-center p-12">
            <Spinner className="size-6" label="Loading activity" />
          </div>
        ) : isError || !data ? (
          <p className="text-muted p-8 text-sm">
            Could not load the activity log. Refresh to try again.
          </p>
        ) : data.items.length === 0 ? (
          <p className="text-muted p-8 text-sm">
            {filtered ? "Nothing matches these filters." : "No activity recorded yet."}
          </p>
        ) : (
          <div className={cn("overflow-x-auto transition-opacity", isFetching && "opacity-60")}>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-line text-subtle border-b text-[11px] font-bold tracking-[0.6px] uppercase">
                  <th className="px-6 py-3.5">When</th>
                  <th className="px-4 py-3.5">Who</th>
                  <th className="px-4 py-3.5">What</th>
                  <th className="px-4 py-3.5">Result</th>
                  <th className="px-4 py-3.5">From</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((entry) => {
                  const note = describeReason(entry);
                  return (
                    <tr key={entry.id} className="border-line border-b align-top last:border-0">
                      <td className="px-6 py-3 whitespace-nowrap">
                        <span className="text-ink block font-medium">{timeAgo(entry.at)}</span>
                        <span className="text-subtle text-xs">{formatDateTime(entry.at)}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-ink block font-medium">
                          {entry.admin.name ||
                            (entry.admin.email ? "Unknown account" : "Not signed in")}
                        </span>
                        <span className="text-subtle text-xs break-all">{entry.admin.email}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-ink block font-medium">
                          {describeAction(entry.action)}
                        </span>
                        <span className="text-subtle font-mono text-[11px]">{entry.action}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap",
                            entry.outcome === "success"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-red-50 text-red-700",
                          )}
                        >
                          {entry.outcome === "success" ? "Succeeded" : "Failed"}
                        </span>
                        {note && <span className="text-muted mt-1 block text-xs">{note}</span>}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          title="Show only this address"
                          className="text-ink block font-mono text-[13px] hover:underline"
                          onClick={() => {
                            setIpDraft(entry.ip);
                            change({ ip: entry.ip });
                          }}
                        >
                          {entry.ip || "unknown"}
                        </button>
                        <span className="text-subtle text-xs" title={entry.userAgent}>
                          {describeDevice(entry.userAgent)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {data && data.total > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-subtle text-xs">
            {data.total.toLocaleString()} entr{data.total === 1 ? "y" : "ies"} · kept for one year
          </p>
          {pageCount > 1 && <Pagination page={page} pageCount={pageCount} onChange={setPage} />}
        </div>
      )}
    </>
  );
}
