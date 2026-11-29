"use client";

import * as stylex from "@stylexjs/stylex";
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
  | { kind: "list"; title: string; status?: string; items: MenuItem[]; cursor: number; hints: string; empty?: string }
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

const LIST_ROWS = 6;

export function ScreenMenu({ view, onTapItem, onChooseFile, onBack }: Props) {
  return (
    <div {...stylex.props(styles.screen)} data-testid="menu" data-view={view.kind}>
      <div {...stylex.props(styles.header)}>
        <span {...stylex.props(styles.title)}>{view.title}</span>
        {view.kind === "list" && view.status && <span {...stylex.props(styles.status)}>{view.status}</span>}
      </div>
      <div {...stylex.props(styles.body)}>
        <Body view={view} onTapItem={onTapItem} onChooseFile={onChooseFile} />
      </div>
      {"hints" in view && (
        <button type="button" {...stylex.props(styles.hints)} onClick={onBack}>
          {view.hints}
        </button>
      )}
    </div>
  );
}

function Body({ view, onTapItem, onChooseFile }: Omit<Props, "onBack">) {
  switch (view.kind) {
    case "list": {
      if (view.items.length === 0) return <p {...stylex.props(styles.empty)}>{view.empty ?? "Nothing here."}</p>;
      const { start, end } = visibleRange(view.cursor, view.items.length, LIST_ROWS);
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
    backgroundImage: "linear-gradient(180deg, #172453 0%, #0c1431 100%)",
    color: "#eef3ff",
    fontFamily: '"Pretendo", system-ui, -apple-system, sans-serif',
    fontSize: "6.4cqh",
    lineHeight: 1.15,
    userSelect: "none",
  },
  header: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: "2cqw",
    paddingBlock: "2.4cqh",
    paddingInline: "3cqw",
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderBottom: "0.6cqh solid rgba(255, 255, 255, 0.12)",
  },
  title: {
    fontWeight: 700,
    fontSize: "7.6cqh",
    letterSpacing: "0.04em",
    textTransform: "uppercase",
  },
  status: {
    color: "#9fb2e8",
    fontSize: "5.4cqh",
    whiteSpace: "nowrap",
  },
  body: {
    position: "relative",
    minHeight: 0,
    overflow: "hidden",
  },
  list: {
    listStyle: "none",
    margin: 0,
    paddingBlock: "1.6cqh",
    paddingInline: 0,
  },
  row: {
    display: "flex",
    alignItems: "center",
    gap: "1.6cqw",
    width: "100%",
    height: "11.2cqh",
    paddingInline: "2.4cqw",
    borderWidth: 0,
    backgroundColor: "transparent",
    color: "inherit",
    font: "inherit",
    textAlign: "left",
    cursor: "pointer",
  },
  rowSelected: {
    backgroundColor: "#f6c945",
    color: "#14193a",
  },
  pointer: {
    width: "3cqw",
    flexShrink: 0,
    fontSize: "5cqh",
  },
  badge: {
    flexShrink: 0,
    paddingInline: "1cqw",
    borderRadius: "1cqh",
    fontSize: "4.6cqh",
    fontWeight: 700,
    color: "#fff",
  },
  swatch: (color: string) => ({
    flexShrink: 0,
    width: "6cqh",
    height: "6cqh",
    borderRadius: "50%",
    backgroundColor: color,
    boxShadow: "0 0 0 0.5cqh rgba(255, 255, 255, 0.6)",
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
    fontSize: "4.8cqh",
    opacity: 0.85,
  },
  detail: {
    flexShrink: 0,
    fontSize: "5cqh",
    opacity: 0.7,
  },
  more: {
    position: "absolute",
    right: "2cqw",
    fontSize: "4.4cqh",
    color: "#9fb2e8",
  },
  moreTop: { top: "0.4cqh" },
  moreBottom: { bottom: "0.4cqh" },
  empty: {
    margin: 0,
    padding: "6cqh 4cqw",
    color: "#9fb2e8",
  },
  center: {
    display: "grid",
    alignContent: "center",
    justifyItems: "center",
    gap: "5cqh",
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
    height: "4.6cqh",
    borderRadius: "2.3cqh",
    backgroundColor: "rgba(255, 255, 255, 0.15)",
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    backgroundColor: "#f6c945",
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
    paddingBlock: "3cqh",
    paddingInline: "6cqw",
    borderWidth: 0,
    borderRadius: "2cqh",
    backgroundColor: "#f6c945",
    color: "#14193a",
    font: "inherit",
    fontWeight: 700,
    cursor: "pointer",
  },
  info: {
    display: "grid",
    gap: "1.2cqh",
    margin: 0,
    paddingBlock: "2.4cqh",
    paddingInline: "3cqw",
    fontSize: "5.2cqh",
  },
  infoRow: {
    display: "flex",
    justifyContent: "space-between",
    gap: "3cqw",
  },
  infoKey: {
    color: "#9fb2e8",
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
    paddingBlock: "1.8cqh",
    paddingInline: "3cqw",
    borderWidth: 0,
    borderTop: "0.6cqh solid rgba(255, 255, 255, 0.12)",
    backgroundColor: "rgba(0, 0, 0, 0.25)",
    color: "#9fb2e8",
    font: "inherit",
    fontSize: "4.8cqh",
    textAlign: "left",
    cursor: "pointer",
  },
});

const badgeStyles = stylex.create({
  GB: { backgroundColor: "#6d7480" },
  GBC: { backgroundColor: "#8a3fb8" },
  GBA: { backgroundColor: "#3058c9" },
});
