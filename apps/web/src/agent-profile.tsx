import { useEffect, useId, useRef, useState } from "react";
import { isGoogleAgent, type LocalAgent, type RuntimeProfiles } from "@superhive/protocol";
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
  const supported = provider === "claude" || isGoogleAgent(provider);
  const [loading, setLoading] = useState(supported && !!load);
  useEffect(() => {
    if (!supported || !load) return;
    let cancelled = false;
    setError(undefined);
    setLoading(true);
    load(provider)
      .then(
        (result) => {
          if (!cancelled) setProfiles(result.profiles);
        },
        (reason: unknown) => {
          if (cancelled) return;
          if (
            reason instanceof LocalApiError &&
            (reason.status === 404 || (isGoogleAgent(provider) && reason.status === 400))
          )
            setProfiles(undefined);
          else setError(reason instanceof Error ? reason.message : String(reason));
        },
      )
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [provider, load, revision, supported]);
  return {
    profiles: supported && profiles?.provider === provider ? profiles : undefined,
    loading: supported && !!load && loading,
    error,
    reload: () => setRevision((n) => n + 1),
  };
}

export function profileLabel(data: RuntimeProfiles, id: string): string {
  if (id === "default")
    return t("跟随默认（{0}）", { 0: profileLabel(data, data.hiveDefault ?? "cli") });
  if (isGoogleAgent(data.provider)) {
    if (id === "cli") return t("沿用 CLI");
    if (id === "official") return t("当前 Google 登录");
  }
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
  google = isGoogleAgent(data?.provider),
}: {
  data: RuntimeProfiles | undefined;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  asDefault?: boolean;
  google?: boolean;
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
      <span id={id}>{asDefault ? t("Hive 默认配置") : google ? t("认证方式") : t("使用配置")}</span>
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
  const google = isGoogleAgent(data.provider);
  const options: SelectOption[] = [
    ...(google
      ? [
          option("cli"),
          { ...option("official"), description: t("使用本机已有登录，所有成员共享。") },
        ]
      : [...(!asDefault ? [option("default")] : []), option("official")]),
    ...data.profiles.map((item) => ({
      value: item.id,
      label: item.name,
      ...(google ? { tag: "API" } : {}),
      ...(item.baseUrl ? { description: item.baseUrl } : {}),
    })),
    ...(!google
      ? [{ value: "cli", label: t("终端配置"), description: t("沿用本机 Claude Code 和项目设置") }]
      : []),
  ];
  if (!options.some((item) => item.value === value))
    options.push({ value, label: t("配置已失效"), disabled: true });
  return options;
}

export function HiveToolsPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: NonNullable<LocalAgent["hiveTools"]>;
  onChange: (next: NonNullable<LocalAgent["hiveTools"]>) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const field = useRef<HTMLDivElement>(null);
  const restore = useReturnFocusOnClose(disabled, () =>
    field.current?.querySelector<HTMLButtonElement>('button[role="combobox"]'),
  );
  return (
    <div
      ref={field}
      className="agent-settings-field launch-field"
      role="group"
      aria-labelledby={id}
    >
      <span id={id}>{t("Hive 工具")}</span>
      <Select<"full" | "compact">
        aria-labelledby={id}
        value={value}
        disabled={disabled}
        menuMinWidth={246}
        options={[
          {
            value: "full",
            label: t("完整加载"),
            description: t("加载当前房间可用的全部 Hive 工具。"),
          },
          {
            value: "compact",
            label: t("精简加载"),
            description: t("保留 10 项工具，支持消息、成员、附件、委派、提问和白板。"),
          },
        ]}
        onChange={(next) => {
          restore(id);
          onChange(next);
        }}
      />
    </div>
  );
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
  const google = isGoogleAgent(agent.provider);
  const save = async (patch: Parameters<LocalAgentsState["updateSettings"]>[1]) => {
    setSaving(true);
    setFailed(undefined);
    try {
      await local.updateSettings(agent.id, patch);
    } catch (reason) {
      setFailed(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };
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
    if (profileId !== agent.profileId) await save({ profileId });
  };
  return (
    <section className="agent-model">
      <div className={google ? "agent-settings-fields" : "agent-settings-field"}>
        <ProfilePicker
          data={profiles}
          value={agent.profileId ?? "cli"}
          onChange={(id) => void change(id)}
          disabled={!local.canManage || saving}
        />
        {google && (
          <HiveToolsPicker
            value={agent.hiveTools ?? "full"}
            disabled={!local.canManage || saving}
            onChange={(hiveTools) => void save({ hiveTools })}
          />
        )}
      </div>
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
            : google
              ? t("更改认证或工具会新开会话，房间聊天保留。")
              : t("切换来源会新开模型会话，保留房间聊天。")}
        </p>
      )}
    </section>
  );
}
