import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { EquipmentSettings } from "@/features/equipment/EquipmentSettings";

export const Route = createFileRoute("/_app/settings_/equipment")({
  head: () => ({
    meta: [
      { title: "Equipment · Untrained Effort" },
      {
        name: "description",
        content: "Record your plates, handles and dumbbell set-up.",
      },
    ],
  }),
  component: EquipmentPage,
});

function EquipmentPage() {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-4 px-4 pt-6 pb-8">
      <header className="flex items-center gap-3">
        <button onClick={() => navigate({ to: "/settings/training" })} className="p-1">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold">Equipment</h1>
          <p className="text-xs text-muted-foreground">Plates, handles and dumbbell pairs</p>
        </div>
      </header>
      <EquipmentSettings />
    </div>
  );
}
