import { useMemo, useState } from "react";
import { View, ScrollView, FlatList } from "react-native";
import { randomUUID } from "expo-crypto";
import { LIMITS, type InvocationStatus } from "@superhive/protocol";
import type {
  MobileArtifact,
  MobileRoom,
  MobileSync,
  MobileTask,
} from "@superhive/protocol/mobile";
import { roomTitle, submissionId, toggleOption, type Client } from "./client";
import {
  Avatar,
  Badge,
  Button,
  Empty,
  Field,
  Footer,
  Icon,
  Label,
  Tap,
  grow,
  page,
  relative,
  row,
  usePalette,
} from "./ui";

export type Screen =
  | { type: "inbox" | "rooms" | "files" | "account" }
  | { type: "task"; room: string; task: string; questionId?: string }
  | { type: "room"; room: string; focus?: string; before?: number }
  | { type: "preview"; file: MobileArtifact };
export type Navigate = (screen: Screen, replace?: boolean) => void;
export type Actions = {
  client: Client;
  busy: boolean;
  disabled: boolean;
  perform: (operation: () => Promise<void>) => Promise<boolean>;
  go: Navigate;
};
const names: Record<InvocationStatus, string> = {
  waiting_human: "等你回答",
  queued: "排队中",
  running: "进行中",
  cancelling: "停止中",
  completed: "已完成",
  blocked: "等你放行",
  timed_out: "结果未知",
  failed: "执行失败",
  cancelled: "已停止",
};
function tone(status: InvocationStatus) {
  if (status === "failed" || status === "timed_out") return "bad";
  if (status === "blocked") return "warn";
  if (status === "completed") return "done";
  return "blue";
}
function taskPage(job: MobileTask): Screen {
  return { type: "task", room: job.roomId, task: job.id, questionId: job.question?.id };
}
function TaskRow({
  source,
  job,
  go,
  highlight,
}: {
  source: string;
  job: MobileTask;
  go: Navigate;
  highlight: boolean;
}) {
  const p = usePalette();
  const heading = job.question?.content || job.summary || names[job.status];
  return (
    <Tap
      label={source + " " + job.agentName + " " + names[job.status] + " " + heading}
      onPress={() => go(taskPage(job))}
      style={[
        row,
        {
          alignItems: "flex-start",
          paddingVertical: 15,
          paddingHorizontal: highlight ? 13 : 2,
          borderRadius: highlight ? 17 : 0,
          borderWidth: highlight ? 1 : 0,
          borderBottomWidth: 1,
          borderColor: highlight ? p.active : p.line,
          backgroundColor: highlight ? p.tint : p.bg,
        },
      ]}
    >
      <Avatar name={job.agentName} />
      <View style={[grow, { gap: 6 }]}>
        <View style={row}>
          <Label bold style={grow} lines={1}>
            {job.agentName}
          </Label>
          <Label size={12} color={p.muted}>
            {relative(job.updatedAt)}
          </Label>
        </View>
        {heading !== names[job.status] && (
          <Label size={job.question ? 17 : 15} bold={!!job.question} lines={3}>
            {heading}
          </Label>
        )}
        <View style={row}>
          <Badge text={names[job.status]} tone={tone(job.status)} />
          <Label style={grow} lines={1} size={13} color={p.muted}>
            # {source}
          </Label>
          <Icon name="next" size={17} color={p.muted} />
        </View>
      </View>
    </Tap>
  );
}
export function Inbox({ data, go }: { data: MobileSync; go: Navigate }) {
  const jobs = useMemo(
    () =>
      data.rooms
        .flatMap((room) => room.tasks.map((job) => ({ room, job })))
        .sort((a, b) => b.job.updatedAt.localeCompare(a.job.updatedAt)),
    [data],
  );
  const pending = jobs
    .filter((i) => ["waiting_human", "failed", "blocked", "timed_out"].includes(i.job.status))
    .sort((a, b) => Number(!!b.job.question) - Number(!!a.job.question));
  const running = jobs.filter((i) => ["running", "queued", "cancelling"].includes(i.job.status));
  const done = jobs.filter((i) => i.job.status === "completed").slice(0, 5);
  const entries = [...pending, ...running, ...done];
  return (
    <FlatList
      contentContainerStyle={page}
      data={entries}
      keyExtractor={(i) => i.job.id}
      ListHeaderComponent={
        <>
          <View style={row}>
            <Label bold size={29}>
              待我处理
            </Label>
            <Badge text={String(pending.length)} />
          </View>
          {!pending.length && (
            <Empty
              icon="check"
              title="暂时没有待处理"
              hint={data.rooms.length ? "有新问题时会显示在这里。" : "请在电脑上检查已授权的房间。"}
            />
          )}
        </>
      }
      renderItem={({ item, index }) => (
        <>
          {item === running[0] && (
            <Label bold size={20}>
              进行中
            </Label>
          )}
          {item === done[0] && (
            <Label bold size={20}>
              最近完成
            </Label>
          )}
          <TaskRow
            job={item.job}
            source={roomTitle(item.room, data.rooms)}
            go={go}
            highlight={index === 0 && !!item.job.question}
          />
        </>
      )}
      ListFooterComponent={
        !entries.length && data.rooms.length ? (
          <Button icon="chat" label="去房间" quiet onPress={() => go({ type: "rooms" }, true)} />
        ) : undefined
      }
    />
  );
}
export function Rooms({ data, go }: { data: MobileSync; go: Navigate }) {
  const p = usePalette();
  const [q, setQ] = useState("");
  return (
    <View style={grow}>
      <View style={page}>
        <Label bold size={28}>
          房间
        </Label>
        {data.rooms.length > 8 && (
          <Field
            placeholder="搜索房间"
            accessibilityLabel="搜索房间"
            value={q}
            onChangeText={setQ}
          />
        )}
      </View>
      <FlatList
        data={data.rooms.filter((r) =>
          (r.name + " " + r.id).toLowerCase().includes(q.trim().toLowerCase()),
        )}
        contentContainerStyle={{ paddingHorizontal: 20 }}
        ListEmptyComponent={<Empty icon="chat" title={q ? "没有匹配的房间" : "没有已授权的房间"} />}
        renderItem={({ item: r }) => {
          const title = roomTitle(r, data.rooms);
          const busy = r.agents.filter((a) => a.status === "busy").length;
          const idle = r.agents.filter((a) => a.status === "online").length;
          return (
            <Tap
              label={title}
              onPress={() => go({ type: "room", room: r.id })}
              style={[row, { paddingVertical: 16, borderColor: p.line, borderBottomWidth: 1 }]}
            >
              <Label bold color={p.active} size={23}>
                #
              </Label>
              <View style={[grow, { gap: 5 }]}>
                <Label bold size={17} lines={title === r.name ? 2 : undefined}>
                  {title}
                </Label>
                <Label color={p.muted} size={13} lines={2}>
                  {!r.agents.length
                    ? "还没有 Agent"
                    : idle +
                      " 空闲 · " +
                      busy +
                      " 忙碌 · " +
                      (r.agents.length - idle - busy) +
                      " 离线"}
                </Label>
              </View>
              {r.unread && <Badge text="未读" />}
              <Icon name="next" color={p.muted} size={18} />
            </Tap>
          );
        }}
      />
    </View>
  );
}
export function Task({
  room,
  job,
  actions,
  canAct,
}: {
  room: MobileRoom;
  job: MobileTask;
  actions: Actions;
  canAct: boolean;
}) {
  const p = usePalette();
  const [selected, setSelected] = useState<string[]>([]);
  const [other, setOther] = useState("");
  const [stopAttempt, setStopAttempt] = useState<number>();
  const confirm = stopAttempt === job.attempts;
  const attempts = useMemo(() => submissionId(randomUUID), []);
  const { client, perform, busy, disabled, go } = actions;
  const question = job.question;
  const multi = question?.question?.multiple ?? false;
  const options = question?.question?.options ?? [];
  const viewRoom = (focus?: string) => go({ type: "room", room: room.id, focus }, true);
  async function submit() {
    if (!question || disabled) return;
    const answer = {
      type: "question.answer" as const,
      questionMessageId: question.id,
      selected,
      other: other.trim() || undefined,
    };
    const ok = await perform(() =>
      client.act(room.id, { ...answer, clientMessageId: attempts.get(answer) }),
    );
    if (ok) viewRoom();
  }
  const canStop = canAct && ["queued", "running", "waiting_human"].includes(job.status);
  return (
    <>
      <ScrollView contentContainerStyle={page} keyboardShouldPersistTaps="handled">
        {question?.context ? (
          <View style={{ padding: 13, backgroundColor: p.surface, borderRadius: 13, gap: 5 }}>
            <Label size={13} bold color={p.muted}>
              原始任务
            </Label>
            <Label selectable>{question.context}</Label>
          </View>
        ) : null}
        <View style={row}>
          <Avatar name={job.agentName} />
          <Label bold style={grow}>
            {job.agentName}
          </Label>
          <Badge text={names[job.status]} tone={tone(job.status)} />
        </View>
        {question ? (
          <View style={{ gap: 10, padding: 15, borderRadius: 18, backgroundColor: p.surface }}>
            <Label bold size={19} selectable>
              {question.content}
            </Label>
            {multi && (
              <Label size={13} color={p.muted}>
                可多选
              </Label>
            )}
            {options.map((option) => {
              const picked = selected.includes(option.key);
              return (
                <Tap
                  key={option.key}
                  label={option.label}
                  selected={picked}
                  disabled={!canAct || busy}
                  style={[
                    row,
                    {
                      padding: 13,
                      borderRadius: 13,
                      borderWidth: 1,
                      borderColor: picked ? p.active : p.line,
                      backgroundColor: picked ? p.tint : p.bg,
                    },
                  ]}
                  onPress={() => {
                    setSelected(toggleOption(selected, option.key, multi));
                    if (!multi) setOther("");
                  }}
                >
                  <View
                    style={{
                      width: 21,
                      height: 21,
                      borderRadius: multi ? 5 : 11,
                      borderWidth: 1,
                      borderColor: picked ? p.blue : p.muted,
                      backgroundColor: picked ? p.blue : p.bg,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {picked && <Icon name="check" size={16} color="#fff" />}
                  </View>
                  <Label bold color={picked ? p.active : p.ink} style={grow}>
                    {option.label}
                  </Label>
                </Tap>
              );
            })}
            {canAct && (
              <Field
                multiline
                maxLength={LIMITS.maxQuestionOtherLength}
                placeholder={options.length ? "填写其他方案" : "输入回答"}
                accessibilityLabel="输入回答"
                editable={!busy}
                value={other}
                onChangeText={(v) => {
                  setOther(v);
                  if (!multi && v.trim()) setSelected([]);
                }}
              />
            )}
          </View>
        ) : (
          <>
            <Label bold size={20}>
              第 {job.attempts} 轮
            </Label>
            {!!job.summary && <Label selectable>{job.summary}</Label>}
            {job.status === "blocked" && (
              <Label color={p.muted}>请在电脑上查看限制和批准请求。</Label>
            )}
          </>
        )}
        <Tap
          label="查看原消息"
          disabled={busy}
          style={row}
          onPress={() => viewRoom(question?.id ?? job.replyMessageId ?? job.messageId)}
        >
          <Label style={grow} color={p.active}>
            查看原消息
          </Label>
          <Icon name="next" size={17} color={p.active} />
        </Tap>
        {canStop &&
          (confirm ? (
            <View style={{ gap: 8 }}>
              <Label>将停止第 {stopAttempt} 轮，包括合并处理的其他消息。</Label>
              <Button
                danger
                label="确认停止这一轮"
                disabled={disabled}
                onPress={async () => {
                  if (
                    await perform(() =>
                      client.act(room.id, {
                        type: "stop",
                        invocationId: job.id,
                        attempts: stopAttempt,
                      }),
                    )
                  )
                    viewRoom();
                }}
              />
              <Button
                quiet
                label="取消"
                disabled={busy}
                onPress={() => setStopAttempt(undefined)}
              />
            </View>
          ) : (
            <Tap
              label="停止任务"
              disabled={disabled}
              style={row}
              onPress={() => setStopAttempt(job.attempts)}
            >
              <Label style={grow} color={p.danger}>
                停止任务
              </Label>
              <Icon name="stop" size={18} color={p.danger} />
            </Tap>
          ))}
      </ScrollView>
      {question && (
        <Footer>
          {canAct ? (
            <>
              <Button
                icon="send"
                label="确认回答"
                disabled={disabled || (!selected.length && !other.trim()) || confirm}
                busy={busy}
                onPress={submit}
              />
              <Label color={p.muted} size={12} style={{ textAlign: "center" }}>
                回答将同步到房间，由 {job.agentName} 继续处理
              </Label>
            </>
          ) : (
            <Label color={p.muted}>当前为只读，请在电脑上回答。</Label>
          )}
        </Footer>
      )}
    </>
  );
}

export function fileSize(n: number) {
  return n >= 1048576
    ? (n / 1048576).toFixed(1) + " MB"
    : Math.max(1, Math.round(n / 1024)) + " KB";
}
export function FileRow({
  file,
  go,
  source,
}: {
  file: MobileArtifact;
  go: Navigate;
  source?: string;
}) {
  const p = usePalette();
  return (
    <Tap
      label={source ? source + " " + file.name : file.name}
      style={[row, { paddingVertical: 13, borderBottomWidth: 1, borderColor: p.line }]}
      onPress={() => go({ type: "preview", file })}
    >
      <Icon
        name={file.kind === "image" ? "image" : file.mime.startsWith("video/") ? "play" : "file"}
        color={p.active}
        size={25}
      />
      <View style={[grow, { gap: 5 }]}>
        <Label bold lines={2}>
          {file.name}
        </Label>
        <Label size={13} color={p.muted} lines={2}>
          {source ? "# " + source + " · " + file.senderName + " · " : ""}
          {fileSize(file.size)}
        </Label>
      </View>
      <Icon name="next" size={17} color={p.muted} />
    </Tap>
  );
}
export function Files({ data, go }: { data: MobileSync; go: Navigate }) {
  const [q, setQ] = useState("");
  return (
    <View style={grow}>
      <View style={page}>
        <Label size={28} bold>
          产物
        </Label>
        <Field
          value={q}
          accessibilityLabel="搜索文件"
          placeholder="搜索最近的文件"
          onChangeText={setQ}
        />
      </View>
      <FlatList
        contentContainerStyle={{ paddingHorizontal: 20 }}
        data={data.artifacts?.filter((a) => a.name.toLowerCase().includes(q.trim().toLowerCase()))}
        ListEmptyComponent={<Empty icon="folder" title={q ? "未找到文件" : "还没有产物"} />}
        ListFooterComponent={
          <Label
            size={12}
            style={{ textAlign: "center", paddingVertical: 12 }}
            color={usePalette().muted}
          >
            每个房间最近 50 个附件
          </Label>
        }
        renderItem={({ item }) => {
          const room = data.rooms.find((r) => r.id === item.roomId);
          return <FileRow file={item} go={go} source={room && roomTitle(room, data.rooms)} />;
        }}
      />
    </View>
  );
}
export { taskPage };
