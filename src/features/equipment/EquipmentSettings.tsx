import { useEffect, useState } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { describeUnlock, stepHint } from "@/lib/equipmentHints";
import {
  configProblems,
  EMPTY_EQUIPMENT,
  ENDS_PER_PAIR,
  getEquipment,
  loadableWeights,
  newId,
  nextLoadableAbove,
  pairWeightKg,
  plateBalances,
  roundKg,
  setEquipment,
  type DumbbellPair,
  type EquipmentConfig,
} from "@/lib/equipment";

/** Parses "2.5" or "2,5"; undefined unless it is a sensible positive weight. */
function parseKg(text: string): number | undefined {
  const n = Number(text.trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 && n <= 100 ? roundKg(n) : undefined;
}

function Stepper(props: {
  value: number;
  onChange: (next: number) => void;
  canIncrease?: boolean;
  canDecrease?: boolean;
  label: string;
}) {
  const { value, onChange, canIncrease = true, canDecrease = true, label } = props;
  return (
    <div className="flex shrink-0 items-center gap-2">
      <button
        type="button"
        aria-label={`Fewer ${label}`}
        disabled={!canDecrease || value <= 0}
        onClick={() => onChange(value - 1)}
        className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary disabled:opacity-40 active:bg-secondary/70"
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="w-6 text-center text-sm font-medium tabular-nums">{value}</span>
      <button
        type="button"
        aria-label={`More ${label}`}
        disabled={!canIncrease}
        onClick={() => onChange(value + 1)}
        className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary disabled:opacity-40 active:bg-secondary/70"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

function KgInput(props: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <input
      inputMode="decimal"
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
      placeholder={props.placeholder}
      className="w-24 rounded-lg border border-border/50 bg-background px-3 py-2 text-sm outline-none"
    />
  );
}

const card = "rounded-2xl border border-border/50 bg-card p-5";

export function EquipmentSettings() {
  const [config, setConfig] = useState<EquipmentConfig>(EMPTY_EQUIPMENT);
  const [loaded, setLoaded] = useState(false);

  // Saved in localStorage, so it can only be read after mount.
  useEffect(() => {
    setConfig(getEquipment());
    setLoaded(true);
  }, []);

  if (!loaded) return null;

  function update(next: EquipmentConfig) {
    setConfig(next);
    setEquipment(next);
  }

  const balances = plateBalances(config);
  const problems = configProblems(config);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Tell the app what you own and how your dumbbells are built. Suggested weight changes can
        then use steps you can actually load, and say which plates to move.
      </p>

      {problems.length > 0 && (
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
          {problems.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      )}

      <PlatesCard config={config} balances={balances} update={update} />
      <HandlesCard config={config} update={update} />
      <PairsCard config={config} update={update} />
    </div>
  );
}

function PlatesCard(props: {
  config: EquipmentConfig;
  balances: ReturnType<typeof plateBalances>;
  update: (c: EquipmentConfig) => void;
}) {
  const { config, balances, update } = props;
  const [draft, setDraft] = useState("");

  function setCount(weightKg: number, count: number) {
    const rest = config.plates.filter((p) => p.weightKg !== weightKg);
    const used = balances.find((b) => b.weightKg === weightKg)?.used ?? 0;
    // A weight that is owned nowhere and used nowhere drops off the list.
    const plates = count <= 0 && used === 0 ? rest : [...rest, { weightKg, count }];
    update({ ...config, plates: plates.sort((a, b) => b.weightKg - a.weightKg) });
  }

  function add() {
    const kg = parseKg(draft);
    if (kg === undefined) return;
    const existing = config.plates.find((p) => p.weightKg === kg)?.count ?? 0;
    setCount(kg, existing + 1);
    setDraft("");
  }

  return (
    <section className={card}>
      <h2 className="text-base font-semibold">Plates</h2>
      <p className="text-xs text-muted-foreground">How many of each plate you own in total.</p>
      <div className="mt-3 divide-y divide-border/50">
        {balances.length === 0 && (
          <p className="py-2 text-sm text-muted-foreground">No plates added yet.</p>
        )}
        {balances.map((b) => (
          <div key={b.weightKg} className="flex items-center justify-between gap-3 py-2">
            <div>
              <p className="text-sm font-medium">{b.weightKg} kg</p>
              <p className="text-xs text-muted-foreground">
                {b.used} in use · {b.spare} spare
              </p>
            </div>
            <Stepper
              label={`${b.weightKg} kg plates`}
              value={b.owned}
              canDecrease={b.owned > b.used}
              onChange={(n) => setCount(b.weightKg, n)}
            />
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2 border-t border-border/50 pt-3">
        <KgInput value={draft} onChange={setDraft} placeholder="e.g. 1.25" />
        <span className="text-sm text-muted-foreground">kg</span>
        <Button size="sm" variant="secondary" onClick={add} disabled={parseKg(draft) === undefined}>
          Add plate
        </Button>
      </div>
    </section>
  );
}

function HandlesCard(props: { config: EquipmentConfig; update: (c: EquipmentConfig) => void }) {
  const { config, update } = props;
  const [label, setLabel] = useState("");
  const [weight, setWeight] = useState("");

  const usedBy = (id: string) => config.pairs.filter((p) => p.handleId === id).length * 2;

  function add() {
    const kg = parseKg(weight);
    if (kg === undefined) return;
    const name = label.trim() || `${kg} kg handle`;
    update({
      ...config,
      handles: [...config.handles, { id: newId("handle"), label: name, weightKg: kg, count: 2 }],
    });
    setLabel("");
    setWeight("");
  }

  return (
    <section className={card}>
      <h2 className="text-base font-semibold">Handles</h2>
      <p className="text-xs text-muted-foreground">
        Weight of one handle with its collars or spinlocks fitted.
      </p>
      <div className="mt-3 divide-y divide-border/50">
        {config.handles.length === 0 && (
          <p className="py-2 text-sm text-muted-foreground">No handles added yet.</p>
        )}
        {config.handles.map((h) => (
          <div key={h.id} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{h.label}</p>
              <p className="text-xs text-muted-foreground">
                {h.weightKg} kg each · {usedBy(h.id)} in use
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Stepper
                label={h.label}
                value={h.count}
                canDecrease={h.count > usedBy(h.id)}
                onChange={(count) =>
                  update({
                    ...config,
                    handles: config.handles.map((x) => (x.id === h.id ? { ...x, count } : x)),
                  })
                }
              />
              <button
                type="button"
                aria-label={`Remove ${h.label}`}
                disabled={usedBy(h.id) > 0}
                onClick={() =>
                  update({ ...config, handles: config.handles.filter((x) => x.id !== h.id) })
                }
                className="ml-1 p-2 text-muted-foreground disabled:opacity-30"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/50 pt-3">
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder='Name, e.g. 14" bar'
          className="min-w-0 flex-1 rounded-lg border border-border/50 bg-background px-3 py-2 text-sm outline-none"
        />
        <KgInput value={weight} onChange={setWeight} placeholder="kg" />
        <Button
          size="sm"
          variant="secondary"
          onClick={add}
          disabled={parseKg(weight) === undefined}
        >
          Add handle
        </Button>
      </div>
    </section>
  );
}

function PairsCard(props: { config: EquipmentConfig; update: (c: EquipmentConfig) => void }) {
  const { config, update } = props;

  function addPair() {
    const handle = config.handles[0];
    if (!handle) return;
    const pair: DumbbellPair = {
      id: newId("pair"),
      name: `Pair ${config.pairs.length + 1}`,
      handleId: handle.id,
      platesPerEnd: [],
    };
    update({ ...config, pairs: [...config.pairs, pair] });
  }

  return (
    <section className={card}>
      <h2 className="text-base font-semibold">Dumbbell pairs</h2>
      <p className="text-xs text-muted-foreground">
        Each pair is two matching dumbbells. Say what is on every end right now.
      </p>
      <div className="mt-3 flex flex-col gap-3">
        {config.pairs.map((pair) => (
          <PairEditor key={pair.id} pair={pair} config={config} update={update} />
        ))}
      </div>
      <Button
        className="mt-3"
        size="sm"
        variant="secondary"
        onClick={addPair}
        disabled={config.handles.length === 0}
      >
        Add pair
      </Button>
      {config.handles.length === 0 && (
        <p className="mt-2 text-xs text-muted-foreground">Add a handle first.</p>
      )}
    </section>
  );
}

function PairEditor(props: {
  pair: DumbbellPair;
  config: EquipmentConfig;
  update: (c: EquipmentConfig) => void;
}) {
  const { pair, config, update } = props;
  const balances = plateBalances(config);
  const weight = pairWeightKg(config, pair);
  const steps = loadableWeights(config, pair.id);
  const hint = stepHint(config, pair.id);
  const next = weight === undefined ? undefined : nextLoadableAbove(config, pair.id, weight);

  function change(patch: Partial<DumbbellPair>) {
    update({
      ...config,
      pairs: config.pairs.map((p) => (p.id === pair.id ? { ...p, ...patch } : p)),
    });
  }

  function setPerEnd(weightKg: number, count: number) {
    const others = pair.platesPerEnd.filter((p) => p !== weightKg);
    const mine = Array<number>(Math.max(0, count)).fill(weightKg);
    change({ platesPerEnd: [...others, ...mine].sort((a, b) => b - a) });
  }

  // Weights worth showing as steppers: everything owned, plus anything this
  // pair already carries that is missing from the list.
  const weights = [...new Set([...balances.map((b) => b.weightKg), ...pair.platesPerEnd])].sort(
    (a, b) => b - a,
  );

  return (
    <div className="rounded-xl border border-border/50 bg-background p-4">
      <div className="flex items-start justify-between gap-2">
        <input
          value={pair.name}
          onChange={(e) => change({ name: e.target.value })}
          aria-label="Pair name"
          className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none"
        />
        <button
          type="button"
          aria-label={`Remove ${pair.name}`}
          onClick={() => update({ ...config, pairs: config.pairs.filter((p) => p.id !== pair.id) })}
          className="p-1 text-muted-foreground"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <select
        value={pair.handleId}
        onChange={(e) => change({ handleId: e.target.value })}
        aria-label="Handle"
        className="mt-2 w-full rounded-lg border border-border/50 bg-card px-3 py-2 text-sm outline-none"
      >
        {config.handles.map((h) => (
          <option key={h.id} value={h.id}>
            {h.label} ({h.weightKg} kg)
          </option>
        ))}
      </select>

      <p className="mt-3 text-xs text-muted-foreground">Plates on each end</p>
      <div className="divide-y divide-border/50">
        {weights.length === 0 && (
          <p className="py-2 text-sm text-muted-foreground">Add some plates above first.</p>
        )}
        {weights.map((kg) => {
          const count = pair.platesPerEnd.filter((p) => p === kg).length;
          const spare = balances.find((b) => b.weightKg === kg)?.spare ?? 0;
          return (
            <div key={kg} className="flex items-center justify-between py-1.5">
              <span className="text-sm">{kg} kg</span>
              <Stepper
                label={`${kg} kg plates per end`}
                value={count}
                canIncrease={spare >= ENDS_PER_PAIR}
                onChange={(n) => setPerEnd(kg, n)}
              />
            </div>
          );
        })}
      </div>

      <div className="mt-3 border-t border-border/50 pt-3 text-sm">
        <p>
          <span className="font-semibold">{weight === undefined ? "—" : `${weight} kg`}</span> each
          {next !== undefined && (
            <span className="text-muted-foreground"> · next step up {next} kg</span>
          )}
        </p>
        {hint && hint.options.length > 0 && (
          <div className="mt-2 rounded-lg bg-secondary/50 p-2 text-xs">
            <p className="font-medium">
              {hint.nextKg === undefined
                ? "Nothing heavier can be loaded."
                : `Next step is a big one: +${roundKg(hint.nextKg - hint.currentKg)} kg.`}
            </p>
            {hint.options.map((option) => (
              <p key={describeUnlock(option)} className="mt-1 text-muted-foreground">
                {describeUnlock(option)}
              </p>
            ))}
          </div>
        )}
        {steps.length > 0 && (
          <p className="mt-1 text-xs text-muted-foreground">
            Can be set to: {steps.join(", ")} kg (using only plates the other pairs aren't holding)
          </p>
        )}
      </div>
    </div>
  );
}
