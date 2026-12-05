import type { LoadAdvice } from "@/features/equipment/loadAdvice";

/** The "how to load it" lines under a weight suggestion. */
export function LoadAdviceText({ advice }: { advice: LoadAdvice | null }) {
  if (!advice) return null;
  return (
    <>
      <p className="mt-1 text-xs text-muted-foreground">{advice.instruction}</p>
      {advice.sharedWith.length > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          Same dumbbells as {advice.sharedWith.join(", ")}, which will be heavier or lighter too.
        </p>
      )}
      {advice.unlockNotes.length > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          That is a big jump. {advice.unlockNotes.join(" ")}
        </p>
      )}
    </>
  );
}
