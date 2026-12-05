import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { SettingsHome } from "@/features/settings/SettingsHome";

export const Route = createFileRoute("/_app/settings")({
  head: () => ({
    meta: [
      { title: "Settings · Untrained Effort" },
      { name: "description", content: "App settings, backup, restore and licenses." },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  return (
    <div className="flex flex-col gap-6 px-4 pt-6 pb-8">
      <PageHeader eyebrow="Settings">
        <p className="text-lg font-semibold leading-snug">App management &amp; data ownership</p>
      </PageHeader>
      <SettingsHome />
    </div>
  );
}
