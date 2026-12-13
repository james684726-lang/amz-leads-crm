"use client";

import { useCRM } from "@/lib/store";
import { EMAIL_TEMPLATES, SMS_TEMPLATES } from "@/lib/templates";
import { copyText } from "@/lib/utils";
import { PageHeader, Section } from "@/components/ui";

export default function TemplatesPage() {
  const { toast } = useCRM();
  return (
    <div>
      <PageHeader title="Email templates" sub="Placeholders: {first} = first name, {company} = company, {date} = meeting date" />
      <div className="grid gap-3 md:grid-cols-2">
        {EMAIL_TEMPLATES.map((t) => (
          <div key={t.key} className="card p-4">
            <div className="mb-1 flex items-center justify-between">
              <h3 className="font-semibold">{t.name}</h3>
              <button className="btn btn-sm" onClick={async () => toast((await copyText(`${t.subject}\n\n${t.body}`)) ? "Template copied" : "Could not copy")}>Copy</button>
            </div>
            <div className="text-xs text-muted">Subject: {t.subject}</div>
            <pre className="mt-2 whitespace-pre-wrap font-sans text-sm text-olive/90">{t.body}</pre>
          </div>
        ))}
      </div>
      <div className="mt-6">
        <Section title="Text message templates">
          <div className="card divide-y divide-line">
            {SMS_TEMPLATES.map((t) => (
              <div key={t.key} className="px-4 py-2 text-sm">
                <span className="font-medium">{t.name}: </span>
                <span className="text-muted">{t.body}</span>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
