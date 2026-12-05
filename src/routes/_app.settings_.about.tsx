import { createFileRoute } from "@tanstack/react-router";
import { AboutSettings } from "@/features/settings/AboutSettings";
import { SettingsSubPage } from "@/features/settings/SettingsSubPage";

export const Route = createFileRoute("/_app/settings_/about")({
  head: () => ({
    meta: [{ title: "About · Untrained Effort" }],
  }),
  component: Page,
});

function Page() {
  return (
    <SettingsSubPage title="About" subtitle="Version and licence">
      <AboutSettings />
    </SettingsSubPage>
  );
}
