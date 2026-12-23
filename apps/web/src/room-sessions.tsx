import { useEffect, useRef, useState } from "react";
import {
  sessionReadKey,
  type ChatMessage,
  type Invocation,
  type RoomSession,
  type RoomSummary,
} from "@superhive/protocol";
import { AppDialog } from "./app-dialog";
import { Icon, PinGlyph } from "./app-icons";
import { Button, IconButton } from "./button";
import { Input } from "./input";
import { Pressable } from "./pressable";
import { Tooltip } from "./tooltip";
import { attentionKind, attentionLabels, concernsMe } from "./attention";
import { t } from "./i18n";
import { serverError } from "./server-text";
import "./styles/room-sessions.css";

type Open = (trigger: HTMLElement) => void;
type Status = { label: string; priority: number };
type Directory = {
  room: RoomSummary;
  current: string | undefined;
  pins: ReadonlySet<string>;
  status: ReadonlyMap<string, Status>;
  readSeqs: Readonly<Record<string, number>>;
  select: (id: string) => void;
};

export function sessionStatuses(
  tasks: Iterable<Invocation>,
  viewer: { username: string; isOwner: boolean },
) {
  const result = new Map<string, Status>();
  for (const task of tasks) {
    const key = sessionReadKey(task.roomId, task.sessionId);
    const kind = attentionKind(task);
    let status: Status | undefined;
    if (kind && concernsMe(task, viewer, kind))
      status = {
        label:
          kind === "question"
            ? t("待回答")
            : kind === "approval"
              ? t("待放行")
              : kind === "decide"
                ? t("待决定")
                : attentionLabels[kind],
        priority: kind === "question" || kind === "approval" || kind === "decide" ? 4 : 1,
      };
    else if (task.status === "running") status = { label: t("执行中"), priority: 3 };
    else if (task.status === "queued") status = { label: t("排队中"), priority: 2 };
    if (status && status.priority > (result.get(key)?.priority ?? 0)) result.set(key, status);
  }
  return result;
}

const title = (item: RoomSession) => (item.id === "main" ? t("主对话") : item.title);

function sorted(items: RoomSession[], pins: ReadonlySet<string>) {
  return [...items].sort(
    (a, b) =>
      Number(b.id === "main") - Number(a.id === "main") ||
      Number(pins.has(b.id)) - Number(pins.has(a.id)) ||
      b.latestSeq - a.latestSeq,
  );
}

export function SessionChevron() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="m4 6 4 4 4-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function SessionTitle({
  roomName,
  session,
  onOpen,
}: {
  roomName: string;
  session: RoomSession | undefined;
  onOpen: Open;
}) {
  const name = session?.title || roomName;
  return (
    <h1 className="session-heading">
      <Tooltip title={name} content={t("切换会话")}>
        <Pressable
          className="session-trigger"
          aria-label={t("切换会话，当前为 {0}", { 0: session ? title(session) : roomName })}
          aria-haspopup="dialog"
          onClick={(event) => onOpen(event.currentTarget)}
        >
          {session?.title && <span className="session-parent">{roomName} / </span>}
          <span className="session-name">{name}</span>
          <SessionChevron />
        </Pressable>
      </Tooltip>
    </h1>
  );
}

export function SessionSummary({
  sessions,
  current,
  jump,
  select,
  onOpen,
}: {
  sessions: RoomSession[];
  current: RoomSession | undefined;
  select: (id?: string) => void;
  onOpen: Open;
  jump: (target: { messageId: string; messageSeq: number }) => void;
}) {
  const source = current?.source;
  const sourceLabel = source && t("原消息 #{0}", { 0: source.seq });
  if (current?.id !== "main")
    return (
      <div className="session-summary">
        <Button size="sm" variant="ghost" onClick={() => select()}>
          <Icon name="arrow-left" size={14} />
          {t("主对话")}
        </Button>
        {source && (
          <Button
            className="session-link"
            size="sm"
            variant="ghost"
            onClick={() => jump({ messageId: source.messageId, messageSeq: source.seq })}
          >
            <Tooltip content={sourceLabel} overflowOnly>
              <span className="session-name">{sourceLabel}</span>
            </Tooltip>
          </Button>
        )}
        {current?.archived && <span>{t("已归档")}</span>}
      </div>
    );
  const live = sessions.filter((item) => item.id !== "main" && !item.archived);
  const recent = live.sort((a, b) => b.latestSeq - a.latestSeq)[0];
  if (!recent) return null;
  return (
    <div className="session-summary">
      <Button size="sm" variant="ghost" onClick={(event) => onOpen(event.currentTarget)}>
        {t("{0} 个子会话", { 0: live.length })}
      </Button>
      <Tooltip content={recent.title}>
        <Button
          className="session-link"
          variant="ghost"
          size="sm"
          onClick={() => select(recent.id)}
        >
          <span className="session-name">{recent.title}</span>
          <Icon name="arrow-right" size={14} />
        </Button>
      </Tooltip>
    </div>
  );
}

function SessionRow({ directory, item }: { directory: Directory; item: RoomSession }) {
  const key = sessionReadKey(directory.room.id, item.id);
  const unread = item.unreadSeq > (directory.readSeqs[key] ?? 0);
  const state = directory.status.get(key);
  const selected = item.id === directory.current;
  return (
    <Pressable
      className="session-row"
      aria-current={selected}
      onClick={() => directory.select(item.id)}
    >
      <Tooltip content={title(item)} overflowOnly>
        <span className="session-name">{title(item)}</span>
      </Tooltip>
      {directory.pins.has(item.id) && <PinGlyph />}
      {state && (
        <span className="session-status" data-priority={state.priority}>
          {state.label}
        </span>
      )}
      {unread && <span className="room-unread" role="img" aria-label={t("未读")} />}
      {selected && <Icon name="check" size={14} />}
    </Pressable>
  );
}

export function SessionBranch({ directory, open }: { directory: Directory; open: Open }) {
  const { room, current, pins } = directory;
  const entries = sorted(
    (room.sessions ?? []).filter((item) => !item.archived || item.id === current),
    pins,
  );
  const rows = entries.slice(0, 4);
  const active = entries.find((item) => item.id === current);
  if (active && !rows.includes(active)) rows[rows.length - 1] = active;
  return (
    <div className="session-branch">
      {rows.map((item) => (
        <SessionRow key={item.id} item={item} directory={directory} />
      ))}
      <Button size="sm" variant="ghost" onClick={(event) => open(event.currentTarget)}>
        {t("查看全部会话")}
      </Button>
    </div>
  );
}

export type SessionPanel = {
  roomId: string;
  create?: boolean;
  archived?: boolean;
  source?: ChatMessage;
  trigger?: HTMLElement;
};

export function SessionDialog({
  panel,
  directory,
  canArchive,
  base,
  token,
  close,
  update,
  pin,
}: {
  panel: SessionPanel;
  canArchive: boolean;
  directory: Directory;
  base: string;
  token: string | undefined;
  close: () => void;
  update: (sessions: RoomSession[]) => void;
  pin: (id: string) => void;
}) {
  const { room, pins } = directory;
  const [creating, setCreating] = useState(!!panel.create);
  const [archived, setArchived] = useState(!!panel.archived);
  const [query, setQuery] = useState("");
  const [name, setName] = useState(
    () => panel.source?.content.replace(/\s+/g, " ").trim().slice(0, 60) ?? "",
  );
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    if (creating) input.current?.select();
  }, [creating]);
  const main: RoomSession = {
    id: "main",
    title: "",
    archived: false,
    firstSeq: 0,
    latestSeq: room.latestSeq,
    unreadSeq: room.unreadSeq ?? room.latestSeq,
  };
  const matches = sorted(
    (room.sessions?.length ? room.sessions : [main]).filter(
      (item) =>
        item.archived === archived &&
        title(item).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    ),
    pins,
  );
  async function write(item?: RoomSession) {
    if (busy || (!item && !name.trim())) return;
    setBusy(item?.id ?? "create");
    setError(undefined);
    try {
      const response = await fetch(
        base + "/api/rooms/" + encodeURIComponent(room.id) + "/sessions",
        {
          method: "POST",
          headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
          body: JSON.stringify(
            item
              ? { id: item.id, archived: !item.archived }
              : { title: name.trim(), sourceMessageId: panel.source?.id },
          ),
        },
      );
      if (!response.ok)
        throw new Error(
          serverError(await response.json().catch(() => undefined)) ?? t("会话保存失败"),
        );
      const result = (await response.json()) as { id: string; sessions: RoomSession[] };
      if (!alive.current) return;
      update(result.sessions);
      if (!item || item.archived) directory.select(result.id);
      else input.current?.focus({ preventScroll: true });
    } catch (reason) {
      if (alive.current) setError(reason instanceof Error ? reason.message : t("会话保存失败"));
    } finally {
      if (alive.current) setBusy(undefined);
    }
  }
  const search = t("搜索会话");
  return (
    <AppDialog
      size="sm"
      className="session-dialog"
      initialFocus={input}
      onClose={close}
      title={creating ? t("新建子会话") : t("{0} 的会话", { 0: room.name })}
      tools={
        !creating && (
          <IconButton
            label={t("新建子会话")}
            onClick={() => {
              setError(undefined);
              setCreating(true);
            }}
          >
            <Icon name="plus" size={18} />
          </IconButton>
        )
      }
      toolbar={
        !creating && (
          <>
            <Input
              ref={input}
              type="search"
              value={query}
              prefix={<Icon name="search" size={15} />}
              placeholder={search}
              aria-label={search}
              onChange={(event) => setQuery(event.target.value)}
              onClear={() => setQuery("")}
            />
            <Button
              variant="ghost"
              aria-pressed={archived}
              onClick={() => {
                setArchived(!archived);
                setError(undefined);
              }}
            >
              {archived ? t("返回会话") : t("已归档")}
            </Button>
          </>
        )
      }
      footer={
        creating && (
          <div className="dialog-actions">
            <Button onClick={close}>{t("取消")}</Button>
            <Tooltip content={!name.trim() ? t("请输入会话名称") : undefined}>
              <Button
                variant="primary"
                type="submit"
                form="session-create"
                disabled={!name.trim() || !token}
                loading={busy === "create"}
              >
                {t("创建")}
              </Button>
            </Tooltip>
          </div>
        )
      }
    >
      {error && (
        <div role="alert" className="session-error">
          {error}
        </div>
      )}
      {creating ? (
        <form
          id="session-create"
          onSubmit={(event) => {
            event.preventDefault();
            void write();
          }}
        >
          <Input
            ref={input}
            value={name}
            maxLength={80}
            placeholder={t("会话名称")}
            aria-label={t("会话名称")}
            onChange={(event) => setName(event.target.value)}
          />
          <p className="session-note">
            {panel.source
              ? t("继续讨论 #{0}，仅带入这条消息。", { 0: panel.source.seq })
              : t("共享房间成员和工作区，Agent 单独记住这里的对话。")}
          </p>
        </form>
      ) : matches.length ? (
        matches.map((item) => (
          <div key={item.id} className="session-entry">
            <SessionRow directory={directory} item={item} />
            {item.id !== "main" && (
              <>
                {!archived && (
                  <IconButton
                    label={pins.has(item.id) ? t("取消置顶") : t("置顶")}
                    aria-pressed={pins.has(item.id)}
                    onClick={() => pin(item.id)}
                  >
                    <PinGlyph />
                  </IconButton>
                )}
                {canArchive && (
                  <Button
                    variant="ghost"
                    disabled={!!busy}
                    loading={busy === item.id}
                    onClick={() => void write(item)}
                  >
                    {archived ? t("恢复") : t("归档")}
                  </Button>
                )}
              </>
            )}
          </div>
        ))
      ) : (
        <p className="session-note">{query ? t("没有匹配的会话") : t("没有已归档的会话")}</p>
      )}
    </AppDialog>
  );
}
