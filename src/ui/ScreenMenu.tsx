"use client";

import * as stylex from "@stylexjs/stylex";
import { useEffect, useRef, useState, type RefObject } from "react";
import { visibleRange } from "../menu/navigation";

export interface MenuItem {
  label: string;
  /** Right-aligned detail, e.g. size. */
  detail?: string;
  /** Small coloured badge before the label, e.g. GBA. */
  badge?: "GB" | "GBC" | "GBA";
  /** On this device (playable offline). */
  local?: boolean;
  /** A colour chip before the label. */
  swatch?: string;
}

export type MenuView =
  | {
      kind: "list";
      title: string;
      status?: string;
      /** Shows a spinner after the status. */
      busy?: boolean;
      items: MenuItem[];
      cursor: number;
      hints: string;
      empty?: string;
    }
  | { kind: "progress"; title: string; detail: string; progress: number | null }
  | { kind: "message"; title: string; detail: string; tone: "info" | "error"; hints: string }
  | { kind: "upload"; title: string; detail: string; hints: string }
  | { kind: "info"; title: string; rows: Array<[string, string]>; hints: string };

interface Props {
  view: MenuView;
  /** Tap on a list row. */
  onTapItem: (index: number) => void;
  /** Tap on the upload screen's file button (a real click, so it can open the picker). */
  onChooseFile: () => void;
  /** Tap on the hints bar: same as B. */
  onBack: () => void;
}

// Row height and list padding, as fractions of the menu's width (matches styles.row/list).
const ROW_HEIGHT = 0.0747;
const LIST_PADDING = 2 * 0.0107;

/** How many list rows fit the menu body, which is as tall as the black area allows. */
function useListRows(body: RefObject<HTMLDivElement | null>): number {
  const [rows, setRows] = useState(6);
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      const width = el.clientWidth;
      setRows(Math.max(3, Math.floor((el.clientHeight - width * LIST_PADDING) / (width * ROW_HEIGHT))));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [body]);
  return rows;
}

function Spinner() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" {...stylex.props(styles.spinner)}>
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M8 2a6 6 0 0 1 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function ScreenMenu({ view, onTapItem, onChooseFile, onBack }: Props) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const rows = useListRows(bodyRef);
  return (
    <div {...stylex.props(styles.screen)} data-testid="menu" data-view={view.kind}>
      <div {...stylex.props(styles.header)}>
        <span {...stylex.props(styles.title)}>{view.title}</span>
        {view.kind === "list" && view.status && (
          <span {...stylex.props(styles.status)}>
            {view.status}
            {view.busy && <Spinner />}
          </span>
        )}
      </div>
      <div ref={bodyRef} {...stylex.props(styles.body)}>
        <Body view={view} rows={rows} onTapItem={onTapItem} onChooseFile={onChooseFile} />
      </div>
      {"hints" in view && (
        <button type="button" {...stylex.props(styles.hints)} onClick={onBack}>
          {view.hints}
        </button>
      )}
    </div>
  );
}

function Body({ view, rows, onTapItem, onChooseFile }: Omit<Props, "onBack"> & { rows: number }) {
  switch (view.kind) {
    case "list": {
      if (view.items.length === 0) return <p {...stylex.props(styles.empty)}>{view.empty ?? "Nothing here."}</p>;
      const { start, end } = visibleRange(view.cursor, view.items.length, rows);
      return (
        <ul {...stylex.props(styles.list)} role="listbox">
          {start > 0 && <li {...stylex.props(styles.more, styles.moreTop)}>▲</li>}
          {view.items.slice(start, end).map((item, i) => {
            const index = start + i;
            const selected = index === view.cursor;
            return (
              <li key={`${index}:${item.label}`} role="option" aria-selected={selected}>
                <button
                  type="button"
                  {...stylex.props(styles.row, selected && styles.rowSelected)}
                  onClick={() => onTapItem(index)}
                  data-testid="menu-item"
                >
                  <span {...stylex.props(styles.pointer)}>{selected ? "▶" : ""}</span>
                  {item.swatch && <span {...stylex.props(styles.swatch(item.swatch))} />}
                  {item.badge && <span {...stylex.props(styles.badge, badgeStyles[item.badge])}>{item.badge}</span>}
                  <span {...stylex.props(styles.label)}>{item.label}</span>
                  {item.local !== undefined && (
                    <span {...stylex.props(styles.where)} title={item.local ? "On this device" : "In the cloud"}>
                      {item.local ? "●" : "○"}
                    </span>
                  )}
                  {item.detail && <span {...stylex.props(styles.detail)}>{item.detail}</span>}
                </button>
              </li>
            );
          })}
          {end < view.items.length && <li {...stylex.props(styles.more, styles.moreBottom)}>▼</li>}
        </ul>
      );
    }
    case "progress":
      return (
        <div {...stylex.props(styles.center)}>
          <p {...stylex.props(styles.text)}>{view.detail}</p>
          <div {...stylex.props(styles.bar)} role="progressbar" aria-valuenow={Math.round((view.progress ?? 0) * 100)}>
            <div
              {...stylex.props(
                styles.fill,
                view.progress === null ? styles.indeterminate : styles.fillWidth(view.progress * 100),
              )}
            />
          </div>
        </div>
      );
    case "message":
      return (
        <div {...stylex.props(styles.center)}>
          <p {...stylex.props(styles.text, view.tone === "error" && styles.error)} role="alert">
            {view.detail}
          </p>
        </div>
      );
    case "upload":
      return (
        <div {...stylex.props(styles.center)}>
          <p {...stylex.props(styles.text)}>{view.detail}</p>
          <button type="button" {...stylex.props(styles.choose)} onClick={onChooseFile} data-testid="choose-file">
            Choose ROM file…
          </button>
        </div>
      );
    case "info":
      return (
        <dl {...stylex.props(styles.info)}>
          {view.rows.map(([key, value]) => (
            <div key={key} {...stylex.props(styles.infoRow)}>
              <dt {...stylex.props(styles.infoKey)}>{key}</dt>
              <dd {...stylex.props(styles.infoValue)}>{value}</dd>
            </div>
          ))}
        </dl>
      );
  }
}

const styles = stylex.create({
  screen: {
    position: "absolute",
    inset: 0,
    display: "grid",
    gridTemplateRows: "auto 1fr auto",
    backgroundColor: "#000",
    color: "#eef3ff",
    fontFamily: '"Pretendo", system-ui, -apple-system, sans-serif',
    fontSize: "4.27cqw",
    lineHeight: 1.15,
    userSelect: "none",
  },
  header: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: "2cqw",
    paddingBlock: "1.6cqw",
    paddingInline: "3cqw",
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "#fff",
  },
  title: {
    fontWeight: 700,
    fontSize: "5.07cqw",
    letterSpacing: "0.04em",
    textTransform: "uppercase",
  },
  status: {
    display: "inline-flex",
    alignItems: "center",
    gap: "1.6cqw",
    color: "#a8a8b0",
    fontSize: "3.6cqw",
    whiteSpace: "nowrap",
  },
  spinner: {
    width: "1em",
    height: "1em",
    flexShrink: 0,
    animationName: stylex.keyframes({ to: { transform: "rotate(360deg)" } }),
    animationDuration: "0.8s",
    animationIterationCount: "infinite",
    animationTimingFunction: "linear",
  },
  body: {
    position: "relative",
    minHeight: 0,
    overflow: "hidden",
  },
  list: {
    listStyle: "none",
    margin: 0,
    paddingBlock: "1.07cqw",
    paddingInline: 0,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: "1.6cqw",
    width: "100%",
    height: "7.47cqw",
    // Same inset as the header, so the ▶ lines up with the title.
    paddingInline: "3cqw",
    borderWidth: 0,
    backgroundColor: "transparent",
    color: "inherit",
    font: "inherit",
    textAlign: "left",
    cursor: "pointer",
  },
  rowSelected: {
    backgroundColor: "#4a4a52",
    color: "#fff",
  },
  pointer: {
    width: "3cqw",
    flexShrink: 0,
    fontSize: "3.33cqw",
  },
  badge: {
    flexShrink: 0,
    paddingInline: "1cqw",
    borderRadius: "0.67cqw",
    fontSize: "3.07cqw",
    fontWeight: 700,
    color: "#fff",
  },
  swatch: (color: string) => ({
    flexShrink: 0,
    width: "4cqw",
    height: "4cqw",
    borderRadius: "50%",
    backgroundColor: color,
    boxShadow: "0 0 0 0.33cqw rgba(255, 255, 255, 0.6)",
  }),
  label: {
    flexGrow: 1,
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  where: {
    flexShrink: 0,
    fontSize: "3.2cqw",
    opacity: 0.85,
  },
  detail: {
    flexShrink: 0,
    fontSize: "3.33cqw",
    opacity: 0.7,
  },
  more: {
    position: "absolute",
    right: "2cqw",
    fontSize: "2.93cqw",
    color: "#a8a8b0",
  },
  moreTop: { top: "0.27cqw" },
  moreBottom: { bottom: "0.27cqw" },
  empty: {
    margin: 0,
    padding: "4cqw 4cqw",
    color: "#a8a8b0",
  },
  center: {
    display: "grid",
    alignContent: "center",
    justifyItems: "center",
    gap: "3.33cqw",
    height: "100%",
    paddingInline: "6cqw",
    textAlign: "center",
  },
  text: {
    margin: 0,
    overflowWrap: "anywhere",
  },
  error: {
    color: "#ffb4a8",
  },
  bar: {
    width: "80%",
    height: "3.07cqw",
    borderRadius: "1.53cqw",
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    backgroundColor: "#4a4a52",
    transition: "width 120ms linear",
  },
  fillWidth: (percent: number) => ({ width: `${percent}%` }),
  indeterminate: {
    width: "35%",
    animationName: stylex.keyframes({
      "0%": { transform: "translateX(-100%)" },
      "100%": { transform: "translateX(300%)" },
    }),
    animationDuration: "1.1s",
    animationIterationCount: "infinite",
    animationTimingFunction: "ease-in-out",
  },
  choose: {
    paddingBlock: "2cqw",
    paddingInline: "6cqw",
    borderWidth: 0,
    borderRadius: "1.33cqw",
    backgroundColor: "#4a4a52",
    color: "#fff",
    font: "inherit",
    fontWeight: 700,
    cursor: "pointer",
  },
  info: {
    display: "grid",
    gap: "0.8cqw",
    margin: 0,
    paddingBlock: "1.6cqw",
    paddingInline: "3cqw",
    fontSize: "3.47cqw",
  },
  infoRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: "3cqw",
  },
  infoKey: {
    color: "#a8a8b0",
    whiteSpace: "nowrap",
  },
  infoValue: {
    margin: 0,
    textAlign: "right",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  hints: {
    paddingBlock: "1.2cqw",
    paddingInline: "3cqw",
    borderWidth: 0,
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: "#fff",
    backgroundColor: "transparent",
    color: "#a8a8b0",
    font: "inherit",
    fontSize: "3.2cqw",
    textAlign: "left",
    cursor: "pointer",
  },
});

const badgeStyles = stylex.create({
  GB: { backgroundColor: "#6d7480" },
  GBC: { backgroundColor: "#8a3fb8" },
  GBA: { backgroundColor: "#3058c9" },
});
