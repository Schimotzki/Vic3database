import { useEffect, useMemo, useState } from "react";
import { InteractiveMapCanvas } from "@/components/InteractiveMapCanvas";
import { LucideIcon } from "@/components/LucideIcon";
import { useApp } from "@/core/app-context";
import { loadMapData, loadVectorMapTopology } from "@/core/data-loader";
import { entityText, localizedCompare, tLocale } from "@/core/i18n";
import { getStateTraitRecords } from "@/core/domain/region-resource-engine";
import { collectSeaStateKeys, type MapLayerMode } from "@/core/map/map-layers";
import type { MapDataPayload, StateTraitRecord, VectorMapTopology } from "@/core/types";
import "@/styles/region-map.css";

interface PlannerMapPickerModalProps {
  open: boolean;
  selectedStateKeys: string[];
  onChangeSelectedStateKeys: (nextKeys: string[]) => void;
  onClose: () => void;
}

/**
 * Lazy-loaded interactive vector map picker modal for Industry Planner & State Statistics.
 * Loads map topology on demand only when opened so initial workbench load stays instant.
 */
export function PlannerMapPickerModal({
  open,
  selectedStateKeys,
  onChangeSelectedStateKeys,
  onClose,
}: PlannerMapPickerModalProps) {
  const { manifest, version, locale, dataset, i18n } = useApp();

  const [mapData, setMapData] = useState<MapDataPayload | null>(null);
  const [vectorTopology, setVectorTopology] = useState<VectorMapTopology | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [layerMode, setLayerMode] = useState<MapLayerMode>("resource");
  const [layerResourceKey, setLayerResourceKey] = useState("building_iron_mine");
  const [layerTraitKey, setLayerTraitKey] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");

  useEffect(() => {
    if (!open || (mapData && vectorTopology)) return;
    let cancelled = false;
    setMapLoading(true);
    Promise.all([
      loadMapData(manifest.id, version),
      loadVectorMapTopology(manifest.id, version),
    ])
      .then(([md, topo]) => {
        if (cancelled) return;
        setMapData(md);
        setVectorTopology(topo);
      })
      .finally(() => {
        if (!cancelled) setMapLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, mapData, vectorTopology, manifest.id, version]);

  const stateRegions = dataset?.stateRegions ?? [];
  const strategicRegions = dataset?.strategicRegions ?? [];
  const countries = dataset?.countries ?? [];
  const cultures = dataset?.cultures ?? [];
  const buildings = dataset?.buildings ?? [];

  const culturesByKey = useMemo(() => new Map(cultures.map((c) => [c.key, c])), [cultures]);
  const buildingsByKey = useMemo(() => new Map(buildings.map((b) => [b.key, b])), [buildings]);
  const stateByKey = useMemo(() => new Map(stateRegions.map((s) => [s.key, s])), [stateRegions]);
  const selectedSet = useMemo(() => new Set(selectedStateKeys), [selectedStateKeys]);

  const seaStateKeys = useMemo(
    () => collectSeaStateKeys(stateRegions, strategicRegions),
    [stateRegions, strategicRegions],
  );

  const availableTraits = useMemo(() => {
    const map = new Map<string, StateTraitRecord>();
    for (const sr of stateRegions) {
      if (seaStateKeys.has(sr.key)) continue;
      for (const tr of getStateTraitRecords(sr)) {
        if (tr.key && !map.has(tr.key)) map.set(tr.key, tr);
      }
    }
    return [...map.values()].sort((a, b) =>
      localizedCompare(entityText(i18n, a, "name", a.key), entityText(i18n, b, "name", b.key), locale),
    );
  }, [stateRegions, seaStateKeys, i18n, locale]);

  const availableResourceKeys = useMemo(() => {
    const set = new Set<string>();
    for (const sr of stateRegions) {
      if (seaStateKeys.has(sr.key)) continue;
      if (Array.isArray(sr.capped_resources)) {
        for (const r of sr.capped_resources) if (r?.key) set.add(r.key);
      } else if (sr.capped_resources && typeof sr.capped_resources === "object") {
        for (const k of Object.keys(sr.capped_resources)) set.add(k);
      }
      for (const r of sr.discoverable_resources || []) if (r?.key) set.add(r.key);
    }
    return [...set].sort();
  }, [stateRegions, seaStateKeys]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="v2-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={tLocale(locale, "v2.ui.1d6a6747", "Select States on Map")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="v2-modal"
        style={{
          width: "min(1260px, 95vw)",
          maxWidth: "95vw",
          height: "min(820px, 90vh)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "12px 16px",
            borderBottom: "1px solid var(--vic-border-subtle)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <LucideIcon name="map" size={18} />
            <strong>
              {tLocale(locale, "v2.ui.0a3a4d8a", "Pick States on Map ({v0})", { v0: selectedStateKeys.length })}
            </strong>
          </div>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            {selectedStateKeys.length > 0 ? (
              <button
                type="button"
                className="v2-btn is-sm"
                onClick={() => onChangeSelectedStateKeys([])}
              >
                {tLocale(locale, "v2.ui.58649f02", "Clear Selection")}
              </button>
            ) : null}
            <button type="button" className="v2-btn is-primary is-sm" onClick={onClose}>
              <LucideIcon name="check" size={14} />
              <span>{tLocale(locale, "v2.ui.23c91b78", "Done")}</span>
            </button>
          </div>
        </div>

        {selectedStateKeys.length > 0 ? (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 6,
              padding: "8px 16px",
              borderBottom: "1px solid var(--vic-border-subtle)",
              maxHeight: 74,
              overflowY: "auto",
              background: "var(--vic-bg-pill)",
            }}
          >
            {selectedStateKeys.map((sk) => (
              <button
                key={sk}
                type="button"
                className="v2-planner-pill-btn is-active"
                style={{ height: 24 }}
                onClick={() => onChangeSelectedStateKeys(selectedStateKeys.filter((k) => k !== sk))}
              >
                <span>{entityText(i18n, stateByKey.get(sk) || { key: sk }, "name", sk)}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        ) : null}

        <div
          style={{
            flex: 1,
            minHeight: 0,
            padding: 12,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <InteractiveMapCanvas
            mapData={mapData}
            vectorTopology={vectorTopology}
            mapLoading={mapLoading}
            stateRegions={stateRegions}
            strategicRegions={strategicRegions}
            countries={countries}
            culturesByKey={culturesByKey}
            buildingsByKey={buildingsByKey}
            vanillaBaseline={null}
            hasVanillaBaseline={false}
            availableResourceKeys={availableResourceKeys}
            availableTraits={availableTraits}
            visibleStateKeys={null}
            selectedStateKeys={selectedSet}
            hintDesktop={
              tLocale(locale, "v2.ui.eecf1dec", "Click: toggle state · Shift+Drag: box select · Scroll: zoom")
            }
            hintMobile={
              tLocale(locale, "v2.ui.8f3e4ab9", "Tap: toggle state · Pinch: zoom")
            }
            onToggleSelectState={(stateKey) => {
              if (selectedSet.has(stateKey)) {
                onChangeSelectedStateKeys(selectedStateKeys.filter((k) => k !== stateKey));
              } else {
                onChangeSelectedStateKeys([...selectedStateKeys, stateKey]);
              }
            }}
            onBoxSelectStates={(keys, additive) => {
              if (additive) {
                onChangeSelectedStateKeys([...new Set([...selectedStateKeys, ...keys])]);
              } else {
                onChangeSelectedStateKeys([...new Set(keys)]);
              }
            }}
            onOpenStateDetail={(stateKey) => {
              if (selectedSet.has(stateKey)) {
                onChangeSelectedStateKeys(selectedStateKeys.filter((k) => k !== stateKey));
              } else {
                onChangeSelectedStateKeys([...selectedStateKeys, stateKey]);
              }
            }}
            layerMode={layerMode}
            onLayerModeChange={setLayerMode}
            layerResourceKey={layerResourceKey}
            onLayerResourceKeyChange={setLayerResourceKey}
            layerTraitKey={layerTraitKey}
            onLayerTraitKeyChange={setLayerTraitKey}
            ownerFilter={ownerFilter}
            onOwnerFilterChange={setOwnerFilter}
          />
        </div>
      </div>
    </div>
  );
}
