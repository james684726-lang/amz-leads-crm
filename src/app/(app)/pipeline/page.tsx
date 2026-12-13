"use client";

import { useCRM } from "@/lib/store";
import { STAGES, STATUS_COLORS } from "@/lib/constants";
import { money } from "@/lib/utils";
import { PageHeader } from "@/components/ui";

export default function PipelinePage() {
  const { leads, applyFilters, openLead, updateLead, canEdit } = useCRM();
  const ls = applyFilters(leads);
  return (
    <div>
      <PageHeader title="Pipeline" sub="Drag a card to another column to change its stage" />
      <div className="-mx-4 overflow-x-auto px-4 pb-4">
        <div className="flex gap-3" style={{ minWidth: STAGES.length * 236 }}>
          {STAGES.map((stage) => {
            const col = ls.filter((l) => l.stage === stage);
            const total = col.reduce((s, l) => s + (Number(l.pending_amount) || 0) + (Number(l.paid_amount) || 0), 0);
            return (
              <div
                key={stage}
                className="w-56 shrink-0 rounded-lg bg-fill/70 p-2"
                onDragOver={(e) => canEdit && e.preventDefault()}
                onDrop={(e) => {
                  const id = e.dataTransfer.getData("text/plain");
                  if (id) updateLead(id, { stage }, `Moved to ${stage}`);
                }}
              >
                <div className="mb-2 px-1">
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span className="truncate">{stage}</span>
                    <span className="rounded-full bg-card px-2 text-xs">{col.length}</span>
                  </div>
                  <div className="text-xs text-muted">{money(total)}</div>
                </div>
                <div className="max-h-[70vh] space-y-1.5 overflow-y-auto">
                  {col.slice(0, 200).map((l) => (
                    <button
                      key={l.id}
                      draggable={canEdit}
                      onDragStart={(e) => e.dataTransfer.setData("text/plain", l.id)}
                      onClick={() => openLead(l.id)}
                      className="block w-full rounded-md border border-line bg-card px-2 py-1.5 text-left text-xs hover:border-olive/40"
                      style={{ borderLeft: `3px solid ${l.meeting_status ? STATUS_COLORS[l.meeting_status] : "#E2DDD0"}` }}
                    >
                      <div className="truncate font-medium">{l.name}</div>
                      <div className="truncate text-muted">{l.company || l.phone || l.email}</div>
                      {(Number(l.pending_amount) > 0 || Number(l.paid_amount) > 0) && (
                        <div className="text-muted">{money((Number(l.pending_amount) || 0) + (Number(l.paid_amount) || 0))}</div>
                      )}
                    </button>
                  ))}
                  {col.length > 200 && <div className="px-1 text-xs text-muted">+{col.length - 200} more (use search)</div>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
