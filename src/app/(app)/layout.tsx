import { CRMProvider } from "@/lib/store";
import { AppShell } from "@/components/Shell";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <CRMProvider>
      <AppShell>{children}</AppShell>
    </CRMProvider>
  );
}
