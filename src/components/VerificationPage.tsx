"use client";

import { useState } from "react";
import { useCRM } from "@/lib/store";
import { VERIFICATION_STATUSES } from "@/lib/constants";
import { LeadList } from "./LeadRow";
import { PageHeader, StatBox, StatRow } from "./ui";

export function VerificationPage({ which }: { which: "Verified" | "Unverified" }) {
  const { leads, applyFilters } = useCRM();
  const [f, setF] = useState("");
  const list = applyFilters(leads).filter((l) => l.verification === which);
  const shown = f ? list.filter((l) => l.verification_status === f) : list;
  return (
    <div>
      <PageHeader title={`${which} clients`} sub={`${list.length} clients`} />
      <StatRow>
        <StatBox label="All" value={list.length} active={!f} onClick={() => setF("")} />
        {VERIFICATION_STATUSES.map((s) => (
          <StatBox key={s} label={s} value={list.filter((l) => l.verification_status === s).length} active={f === s} onClick={() => setF(f === s ? "" : s)} />
        ))}
      </StatRow>
      <LeadList leads={shown} empty="No clients here." />
    </div>
  );
}
