import { FileText, Info } from "lucide-react";
import { APP_VERSION } from "@/features/settings/appInfo";
import { Row } from "@/features/settings/Row";
import { SCHEMA_VERSION } from "@/lib/backup";

export function AboutSettings() {
  return (
    <>
      {/* App Info */}
      <section className="rounded-2xl border border-border/50 bg-card p-5">
        <div className="mb-4 flex items-center gap-2">
          <Info className="h-4 w-4 text-primary" />
          <h2 className="text-base font-semibold">App Information</h2>
        </div>
        <dl className="space-y-2 text-sm">
          <Row label="App version" value={APP_VERSION} />
          <Row label="Schema version" value={String(SCHEMA_VERSION)} />
        </dl>
      </section>

      {/* License */}
      <section className="rounded-2xl border border-border/50 bg-card p-5">
        <div className="mb-4 flex items-center gap-2">
          <FileText className="h-4 w-4 text-primary" />
          <h2 className="text-base font-semibold">License</h2>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Untrained Effort is licensed under the{" "}
          <a
            href="https://www.gnu.org/licenses/gpl-3.0.html"
            target="_blank"
            rel="noreferrer"
            className="text-primary underline"
          >
            GNU General Public License v3.0
          </a>{" "}
          (GPL-3.0).
        </p>
      </section>
    </>
  );
}
