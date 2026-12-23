import { useEffect, useRef, useState } from "react";
import type { LocalAgent, LocalAgentModelsResponse, Participant } from "@superhive/protocol";

function modelSource(agent: Pick<LocalAgent, "provider" | "resolvedProfileId">) {
  return agent.resolvedProfileId && agent.resolvedProfileId !== "cli"
    ? agent.provider + ":" + agent.resolvedProfileId
    : agent.provider;
}

/** 每种运行时能选的模型（服务端按运行时缓存）：用来把模型 id 换成名称、找出运行时自己的默认模型 */
export type RuntimeModelLists = ReadonlyMap<string, LocalAgentModelsResponse>;

/**
 * 本机 Agent 用到的每种运行时和接入配置各拉一次模型列表（同配置共用，
 * 不会每个 Agent 都跑一遍 CLI）。拉不到的就没有，显示时退回模型 id。
 */
export function useRuntimeModels(
  agents: ReadonlyArray<Pick<LocalAgent, "id" | "provider" | "resolvedProfileId">>,
  load: ((id: string) => Promise<LocalAgentModelsResponse>) | undefined,
): RuntimeModelLists {
  const [lists, setLists] = useState<Map<string, LocalAgentModelsResponse>>(() => new Map());
  // 同一运行时的不同网关可能给相同 ID 定义不同的模型名称和默认值。
  const firstByProvider = new Map<string, string>();
  for (const agent of agents) {
    const source = modelSource(agent);
    if (!firstByProvider.has(source)) firstByProvider.set(source, agent.id);
  }
  const key = [...firstByProvider.keys()].sort().join(",");
  // 接口函数每次渲染可能是新的：只在运行时集合变了时重拉
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    const load = loadRef.current;
    if (!load || !key) return;
    let cancelled = false;
    for (const [provider, id] of firstByProvider) {
      load(id).then(
        (list) => {
          if (cancelled || !list.models.length) return;
          setLists((current) => new Map(current).set(provider, list));
        },
        () => undefined,
      );
    }
    return () => {
      cancelled = true;
    };
    // firstByProvider 由 key 决定
  }, [key]);
  return lists;
}

/** Claude 的完整模型 id 没有现成名称：claude-opus-5-5[1m] → Opus 5.5 (1M) */
function claudeName(id: string): string | undefined {
  const match = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(\[1m\])?$/i.exec(id);
  if (!match) return undefined;
  const family = match[1]!.charAt(0).toUpperCase() + match[1]!.slice(1).toLowerCase();
  const version = match[3] ? `${match[2]}.${match[3]}` : match[2];
  return `${family} ${version}${match[4] ? " (1M)" : ""}`;
}

/**
 * 模型的显示名：CLI 给了名称用名称，Claude 的完整 id 换成「Opus 5.5」，再不行用 models.dev 资料库里对上的名称，
 * 都没有就是 id 本身
 */
export function modelDisplayName(id: string, list?: LocalAgentModelsResponse): string {
  const entry = list?.models.find((model) => model.id === id);
  return entry?.label?.trim() || claudeName(id) || entry?.catalog?.name.trim() || id;
}

/** 成员行只省去重复的厂商前缀。保留版本、变体和网关起的名字，详情仍用完整名称。 */
export function shortMemberModel({ id, name }: { id: string; name: string }): string {
  if (name !== id) return name.replace(/^Claude (?=Opus\b|Sonnet\b|Haiku\b)/i, "");
  const model = id.split("/").at(-1) || id;
  return claudeName(model) ?? model.replace(/^gpt-(?=\d)/i, "GPT-");
}

/**
 * 成员在用的模型：这个房间上一轮实际用的（运行时报的，Hive 重启后也在）；没回复过就用本机 Agent 设置里选的；
 * 设置是「运行时默认」就用运行时列出的默认模型；都不知道返回 undefined
 */
export function memberModel(
  participant: Pick<Participant, "username" | "provider" | "lastModel">,
  localAgents: ReadonlyArray<Pick<LocalAgent, "name" | "model" | "provider" | "resolvedProfileId">>,
  lists: RuntimeModelLists,
): { id: string; name: string } | undefined {
  const name = participant.username.toLocaleLowerCase();
  const local = localAgents.find(
    (agent) =>
      agent.name.toLocaleLowerCase() === name &&
      (!participant.provider || participant.provider === agent.provider),
  );
  const provider = local ? modelSource(local) : participant.provider;
  const list = provider ? lists.get(provider) : undefined;
  const id =
    participant.lastModel?.id ||
    local?.model ||
    (local ? list?.models.find((model) => model.isDefault)?.id : undefined);
  return id ? { id, name: modelDisplayName(id, list) } : undefined;
}
