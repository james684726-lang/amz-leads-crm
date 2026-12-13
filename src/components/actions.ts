"use client";
import { e164, prettyPhone, copyText } from "@/lib/utils";
import type { Lead } from "@/lib/types";

/** Opens Zoom Phone with the US-formatted number. Returns false if there is no number. */
export function dialZoomPhone(phone: string | null | undefined): boolean {
  const n = e164(phone);
  if (!n) return false;
  window.open(`zoomphonecall://${n}`, "_blank");
  return true;
}

export function openZoomMeeting() {
  window.open("https://zoom.us/start/videomeeting", "_blank", "noopener");
}

export async function copyNumber(lead: Lead) {
  return copyText(prettyPhone(lead.phone));
}
