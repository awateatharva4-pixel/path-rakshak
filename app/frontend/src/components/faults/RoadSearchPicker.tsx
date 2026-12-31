import React, { useDeferredValue, useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { CorridorMeta } from "../../types/api";
import { uiModePlain } from "../../utils/plainLabels";
import {
  buildRoadSearchIndex,
  searchCorridors,
  type RoadModeFilter,
} from "../../utils/roadSearch";

interface Props {
  corridors: CorridorMeta[];
  selectedId: string;
  onSelect: (corridorId: string) => void;
  engineerView: boolean;
}

const ROW_HEIGHT = 56;
const LIST_HEIGHT = 280;
const OVERSCAN = 6;

function shortId(id: string): string {
  return id.length > 20 ? `…${id.slice(-16)}` : id;
}

export const RoadSearchPicker: React.FC<Props> = ({
  corridors,
  selectedId,
  onSelect,
  engineerView,
}) => {
  const inputId = useId();
  const listboxId = useId();
  const [query, setQuery] = useState("");
  const [modeFilter, setModeFilter] = useState<RoadModeFilter>("all");
  const [scrollTop, setScrollTop] = useState(0);
  const [activeIdx, setActiveIdx] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const deferredQuery = useDeferredValue(query);
  const index = useMemo(() => buildRoadSearchIndex(corridors), [corridors]);
  const matches = useMemo(
    () => searchCorridors(index, deferredQuery, modeFilter),
    [index, deferredQuery, modeFilter]
  );

  const resetListScroll = () => {
    setScrollTop(0);
    setActiveIdx(0);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  const total = matches.length;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(LIST_HEIGHT / ROW_HEIGHT) + OVERSCAN * 2;
  const endIdx = Math.min(total, startIdx + visibleCount);
  const totalHeight = total * ROW_HEIGHT;

  const ensureVisible = (idx: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const itemTop = idx * ROW_HEIGHT;
    const itemBot = itemTop + ROW_HEIGHT;
    if (itemTop < el.scrollTop) {
      el.scrollTop = itemTop;
    } else if (itemBot > el.scrollTop + LIST_HEIGHT) {
      el.scrollTop = itemBot - LIST_HEIGHT;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (total === 0) {
      if (e.key === "Escape" && (query || modeFilter !== "all")) {
        e.preventDefault();
        setQuery("");
        setModeFilter("all");
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = Math.min(total - 1, activeIdx + 1);
      setActiveIdx(next);
      ensureVisible(next);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = Math.max(0, activeIdx - 1);
      setActiveIdx(prev);
      ensureVisible(prev);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIdx(0);
      ensureVisible(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIdx(total - 1);
      ensureVisible(total - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const picked = matches[activeIdx];
      if (picked) onSelect(picked.corridor_id);
    } else if (e.key === "Escape" && query) {
      e.preventDefault();
      setQuery("");
    }
  };

  const chips: Array<{ id: RoadModeFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: index.counts.all },
    { id: "road", label: "Roads", count: index.counts.road },
    { id: "bridge", label: "Bridges", count: index.counts.bridge },
    { id: "bus", label: "Bus Links", count: index.counts.bus },
  ];

  const activeDescendant =
    total > 0 && matches[activeIdx] ? `${listboxId}-opt-${activeIdx}` : undefined;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
        <label htmlFor={inputId} style={{ fontSize: 13, fontWeight: 700 }}>
          Search &amp; Pick Road
        </label>
        <span
          role="status"
          aria-live="polite"
          className="tabular"
          style={{ fontSize: 12, color: "var(--text-secondary)", fontWeight: 600 }}
        >
          Showing {total.toLocaleString()} of {index.counts.all.toLocaleString()}
        </span>
      </div>

      <div style={{ position: "relative" }}>
        <Search
          size={15}
          aria-hidden="true"
          style={{
            position: "absolute",
            left: 10,
            top: "50%",
            transform: "translateY(-50%)",
            color: "var(--text-muted)",
            pointerEvents: "none",
          }}
        />
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listboxId}
          aria-activedescendant={activeDescendant}
          aria-autocomplete="list"
          className="pr-input"
          value={query}
          onChange={(e) => { setQuery(e.target.value); resetListScroll(); }}
          onKeyDown={handleKeyDown}
          placeholder="Try 'chamarajapet', 'majestic', 'kanakapura'..."
          style={{ paddingLeft: 32, paddingRight: query ? 34 : 10 }}
        />
        {query && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Clear road search"
            onClick={() => { setQuery(""); resetListScroll(); }}
            style={{
              position: "absolute",
              right: 4,
              top: "50%",
              transform: "translateY(-50%)",
              width: 26,
              height: 26,
            }}
          >
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} role="group" aria-label="Filter corridor type">
        {chips.map((chip) => {
          const active = modeFilter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => { setModeFilter(chip.id); resetListScroll(); }}
              aria-pressed={active}
              style={{
                padding: "4px 10px",
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 600,
                border: active ? "1px solid var(--accent-sage)" : "1px solid var(--border-subtle)",
                background: active ? "rgba(44, 94, 79, 0.12)" : "var(--bg-surface)",
                color: active ? "var(--accent-sage-text)" : "var(--text-secondary)",
                cursor: "pointer",
              }}
            >
              {chip.label} ({chip.count.toLocaleString()})
            </button>
          );
        })}
      </div>

      <div
        ref={scrollRef}
        id={listboxId}
        role="listbox"
        aria-label="Matching roads"
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        style={{
          height: LIST_HEIGHT,
          overflowY: "auto",
          border: "1px solid var(--border-strong)",
          borderRadius: 12,
          background: "var(--bg-surface)",
          position: "relative",
        }}
      >
        {total === 0 ? (
          <div
            style={{
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              padding: 16,
              textAlign: "center",
              color: "var(--text-secondary)",
              fontSize: 13,
            }}
          >
            <div style={{ fontWeight: 700, color: "var(--text-primary)" }}>
              No matching roads found
            </div>
            <div>Try another spelling or clear your search filters.</div>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setQuery("");
                setModeFilter("all");
                resetListScroll();
              }}
              style={{ padding: "6px 12px", fontSize: 12 }}
            >
              Clear search &amp; filters
            </button>
          </div>
        ) : (
          <div style={{ height: totalHeight, position: "relative", width: "100%" }}>
            {matches.slice(startIdx, endIdx).map((c, offset) => {
              const idx = startIdx + offset;
              const isSelected = c.corridor_id === selectedId;
              const isActive = idx === activeIdx;
              return (
                <div
                  key={c.corridor_id}
                  id={`${listboxId}-opt-${idx}`}
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    setActiveIdx(idx);
                    onSelect(c.corridor_id);
                  }}
                  onMouseEnter={() => setActiveIdx(idx)}
                  style={{
                    position: "absolute",
                    top: idx * ROW_HEIGHT,
                    left: 0,
                    right: 0,
                    height: ROW_HEIGHT,
                    padding: "6px 12px",
                    boxSizing: "border-box",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    gap: 2,
                    cursor: "pointer",
                    borderBottom: "1px solid var(--border-subtle)",
                    background: isSelected
                      ? "rgba(44, 94, 79, 0.14)"
                      : isActive
                        ? "var(--bg-muted)"
                        : "transparent",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: isSelected ? 700 : 600,
                        color: isSelected ? "var(--accent-sage-text)" : "var(--text-primary)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {c.display_name}
                    </span>
                    <span
                      className="mono"
                      style={{ fontSize: 11, color: "var(--text-muted)", flexShrink: 0 }}
                    >
                      {engineerView ? c.corridor_id : shortId(c.corridor_id)}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)", display: "flex", gap: 8 }}>
                    <span>{uiModePlain(c.ui_mode)}</span>
                    <span>{c.lit ? "Lit" : "Unlit"}</span>
                    <span>{c.step_free ? "Step-free" : "Stairs"}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
