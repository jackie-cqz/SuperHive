import { useEffect, useId, useRef, useState } from "react";
import type { LocalAgent, RuntimeProfiles } from "@superhive/protocol";
import { Button } from "./button";
import { confirmAction } from "./confirm-dialog";
import { t } from "./i18n";
import { useReturnFocusOnClose } from "./focus-return";
import { LocalApiError, type LocalAgentsState } from "./local-agents";
import { Select, type SelectOption } from "./select";

type ProfileApi = Partial<Pick<LocalAgentsState, "runtimeProfiles">>;

export function useProfiles(provider: string, local: ProfileApi) {
  const [profiles, setProfiles] = useState<RuntimeProfiles>();
  const [error, setError] = useState<string>();
  const [revision, setRevision] = useState(0);
  const load = local.runtimeProfiles;
  const [loading, setLoading] = useState(provider === "claude" && !!load);
  useEffect(() => {
    if (provider !== "claude" || !load) return;
    let cancelled = false;
    setError(undefined);
    setLoading(true);
    load("claude")
      .then(
        (result) => {
          if (!cancelled) setProfiles(result.profiles);
        },
        (reason: unknown) => {
          if (cancelled) return;
          if (reason instanceof LocalApiError && reason.status === 404) setProfiles(undefined);
          else setError(reason instanceof Error ? reason.message : String(reason));
        },
      )
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [provider, load, revision]);
  return {
    profiles: provider === "claude" ? profiles : undefined,
    loading: provider === "claude" && !!load && loading,
    error,
    reload: () => setRevision((n) => n + 1),
  };
}

export function profileLabel(data: RuntimeProfiles, id: string): string {
  if (id === "default")
    return t("跟随默认（{0}）", { 0: profileLabel(data, data.hiveDefault ?? "cli") });
  if (id === "cli") return t("终端配置");
  if (id === "official") return t("官方订阅");
  return data.profiles.find((item) => item.id === id)?.name ?? t("配置已失效");
}

export function needsClaudeLogin(data: RuntimeProfiles, value: string) {
  return (
    (value === "default" ? data.hiveDefault : value) === "official" && data.official?.login === "no"
  );
}

export function independentSession(agent: LocalAgent) {
  return (
    !!agent.profilePendingRestart ||
    (!!agent.resolvedProfileId && agent.resolvedProfileId !== "cli")
  );
}

export function ProfilePicker({
  data,
  value,
  onChange,
  disabled = false,
  asDefault = false,
}: {
  data: RuntimeProfiles | undefined;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  asDefault?: boolean;
}) {
  const id = useId();
  const field = useRef<HTMLDivElement>(null);
  const trigger = () => field.current?.querySelector<HTMLButtonElement>('button[role="combobox"]');
  const refocusAfterSave = useReturnFocusOnClose(disabled, trigger);
  return (
    <div
      ref={field}
      className="agent-settings-field launch-field"
      role="group"
      aria-labelledby={id}
    >
      <span id={id}>{asDefault ? t("Hive 默认配置") : t("使用配置")}</span>
      <Select
        aria-labelledby={id}
        value={value}
        invalid={!!data && needsClaudeLogin(data, value)}
        options={data ? profileOptions(data, value, asDefault) : [{ value, label: t("加载中…") }]}
        onChange={(next) => {
          // 统一下拉先通知选中项，随后才关闭。确认框要把焦点交还给按钮，而非即将卸载的过滤框。
          trigger()?.focus({ preventScroll: true });
          refocusAfterSave(id);
          onChange(next);
        }}
        disabled={disabled || !data}
        filterLabel={t("过滤配置")}
        menuMinWidth={240}
      />
    </div>
  );
}

function profileOptions(data: RuntimeProfiles, value: string, asDefault: boolean) {
  const option = (id: string): SelectOption => ({
    value: id,
    label: profileLabel(data, id),
    ...(needsClaudeLogin(data, id)
      ? {
          disabled: true,
          tag: t("未登录"),
          description: id === "default" ? t("官方订阅") : t("请在 Claude Code 接入设置里登录。"),
        }
      : {}),
  });
  const options: SelectOption[] = [
    ...(!asDefault ? [option("default")] : []),
    option("official"),
    ...data.profiles.map((item) => ({
      value: item.id,
      label: item.name,
      ...(item.baseUrl ? { description: item.baseUrl } : {}),
    })),
    { value: "cli", label: t("终端配置"), description: t("沿用本机 Claude Code 和项目设置") },
  ];
  if (!options.some((item) => item.value === value))
    options.push({ value, label: t("配置已失效"), disabled: true });
  return options;
}

export function ProfileError({ message, reload }: { message: string; reload: () => void }) {
  return (
    <p className="local-agent-error" role="alert">
      {message}{" "}
      <Button variant="link" onClick={reload}>
        {t("重试")}
      </Button>
    </p>
  );
}

export function AgentProfileSettings({
  agent,
  local,
}: {
  agent: LocalAgent;
  local: ProfileApi & Pick<LocalAgentsState, "canManage" | "updateSettings">;
}) {
  const { profiles, error, reload } = useProfiles(agent.provider, local);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<string>();
  if (error) return <ProfileError message={error} reload={reload} />;
  if (!profiles?.hiveDefault) return null;
  const change = async (profileId: string) => {
    if (needsClaudeLogin(profiles, profileId)) return;
    const resolved = profileId === "default" ? profiles.hiveDefault : profileId;
    if (
      resolved !== agent.resolvedProfileId &&
      !(await confirmAction({
        title: t("将 {0} 切换到「{1}」？", { 0: agent.name, 1: profileLabel(profiles, profileId) }),
        message: t(
          "切换时使用新配置的默认模型，各房间新开模型会话。当前任务会先完成，聊天记录保留。",
        ),
        confirmLabel: t("切换配置"),
      }))
    )
      return;
    setSaving(true);
    setFailed(undefined);
    try {
      await local.updateSettings(agent.id, { profileId });
    } catch (reason) {
      setFailed(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="agent-model">
      <ProfilePicker
        data={profiles}
        value={agent.profileId ?? "cli"}
        onChange={(id) => void change(id)}
        disabled={!local.canManage || saving}
      />
      {needsClaudeLogin(profiles, agent.profileId ?? "cli") && !failed ? (
        <ProfileError
          message={t("请先在设置 → Agent 运行时 → Claude Code → 接入，登录官方订阅。")}
          reload={reload}
        />
      ) : failed ? (
        <p role="alert" className="local-agent-error">
          {failed}
        </p>
      ) : (
        <p className="agent-mcp-hint" role="status">
          {agent.profilePendingRestart
            ? agent.status === "stopped" || agent.status === "crashed"
              ? t("下次启动时切换配置")
              : t("任务完成后切换配置")
            : t("切换来源会新开模型会话，保留房间聊天。")}
        </p>
      )}
    </section>
  );
}
