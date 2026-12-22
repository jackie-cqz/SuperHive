import { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Platform,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  useColorScheme,
  BackHandler,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { ApiError, createClient, roomTitle, syncPath, type Session } from "./client";
import { restore, save } from "./session";
import { useSync } from "./use-sync";
import { Pair } from "./Pair";
import { Files, Rooms, Task, Inbox, type Actions, type Screen, type Navigate } from "./screens";
import { randomUUID } from "expo-crypto";
import { createDrafts } from "./drafts";
import { Room } from "./Room";
import { Preview } from "./Preview";
import { Brand, Button, Empty, Icon, Label, Tap, Tool, grow, page, row, usePalette } from "./ui";

const tabs = [
  { type: "inbox", label: "待处理", icon: "inbox" },
  { type: "rooms", label: "房间", icon: "chat" },
  { type: "files", label: "产物", icon: "folder" },
  { type: "account", label: "我的", icon: "user" },
] as const;
function Connected({ session, clear }: { session: Session; clear: (notice: string) => void }) {
  const client = useMemo(() => createClient(session), [session]);
  const [drafts] = useState(() => createDrafts(randomUUID));
  const expired = useCallback(() => clear("登录已失效，请重新配对。"), [clear]);
  const [stack, setStack] = useState<Screen[]>([{ type: "inbox" }]);
  const [confirm, setConfirm] = useState(false);
  const screen = stack[stack.length - 1]!;
  const p = usePalette();
  const path = syncPath(screen.type === "room" ? screen : { artifacts: screen.type === "files" });
  const sync = useSync(client, path, expired);
  const { data, connected, busy } = sync;
  const room = "room" in screen ? data?.rooms.find((r) => r.id === screen.room) : undefined;
  const task =
    screen.type === "task"
      ? room?.tasks.find((i) => i.id === screen.task && i.question?.id === screen.questionId)
      : undefined;
  const detail = screen.type === "room" || screen.type === "task" || screen.type === "preview";
  const go: Navigate = (next, replace = false) => {
    if (!["room", "task", "preview"].includes(next.type)) setStack([next]);
    else
      setStack((prev) => {
        const stack = replace && prev.length > 1 ? prev.slice(0, -1) : prev;
        return [
          ...(next.type === "room" && stack.at(-1)?.type === "room" ? stack.slice(0, -1) : stack),
          next,
        ];
      });
    setConfirm(false);
    sync.dismiss();
  };
  const back = () => {
    if (!busy) {
      setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
      sync.dismiss();
    }
  };
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const handle = BackHandler.addEventListener("hardwareBackPress", () => {
      if (busy) return true;
      if (confirm) {
        setConfirm(false);
        return true;
      }
      if (!detail) return false;
      back();
      return true;
    });
    return () => handle.remove();
  });
  const actions: Actions = {
    client,
    go,
    busy,
    disabled: busy || !connected || !sync.ready,
    perform: sync.perform,
  };
  const header =
    screen.type === "preview"
      ? "产物预览"
      : room && data
        ? "# " + roomTitle(room, data.rooms)
        : "房间";
  const host = session.origin.slice(8);
  async function signOut() {
    const ok = await sync.perform(async () => {
      try {
        await client.logout();
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 401)) throw e;
      }
    });
    if (ok) clear("");
  }
  return (
    <>
      <View
        style={[
          row,
          {
            paddingHorizontal: detail ? 9 : 19,
            paddingVertical: 10,
            borderBottomWidth: detail ? 1 : 0,
            borderColor: p.line,
          },
        ]}
      >
        {detail ? <Tool name="back" label="返回" onPress={back} disabled={busy} /> : <Brand />}
        <View style={[grow, { alignItems: detail ? "center" : "flex-start" }]}>
          <Label bold size={18} lines={1}>
            {detail ? header : "SuperHive"}
          </Label>
          <Label size={12} color={connected ? p.green : p.muted} lines={1}>
            {connected ? (data?.canAct ? "已连接" : "只读") : sync.failure ? "离线" : "连接中"} ·{" "}
            {host}
          </Label>
        </View>
        <Tool name="refresh" label="刷新" onPress={sync.refresh} disabled={busy} />
      </View>
      {sync.failure || sync.error ? (
        <Tap
          label="重试同步"
          onPress={() => {
            sync.dismiss();
            sync.refresh();
          }}
          style={{ paddingHorizontal: 18, paddingVertical: 8, backgroundColor: p.bad }}
        >
          <Label color={p.danger} size={14}>
            {sync.error || sync.failure} 点此刷新
          </Label>
        </Tap>
      ) : null}
      {screen.type === "account" ? (
        <ScrollView contentContainerStyle={page}>
          <Label bold size={28}>
            我的
          </Label>
          <Label bold size={18}>
            已配对的电脑
          </Label>
          <Label selectable>{session.origin}</Label>
          <Label color={p.muted}>
            {data ? (data.canAct ? "可以派活、回答和停止任务" : "只读") : "正在核对权限"}
          </Label>
          {data?.rooms.map((r) => (
            <View style={row} key={r.id}>
              <Label style={grow}># {roomTitle(r, data.rooms)}</Label>
              <Label color={p.muted}>{r.username}</Label>
            </View>
          ))}
          <Label color={p.muted}>
            最迟于 {new Date(session.expiresAt).toLocaleDateString()} 重新配对
          </Label>
          <Label color={p.muted}>可在电脑的「设置 → 设备 → 手机配对」中断开连接。</Label>
          {confirm ? (
            <>
              <Label bold>退出后需要重新扫码。</Label>
              <Button danger label="确认退出" disabled={busy} onPress={signOut} />
              {!connected && (
                <Button
                  quiet
                  label="仅清除本机登录"
                  onPress={() => clear("请在电脑的设备设置中断开这台手机。")}
                />
              )}
              <Button quiet label="取消" onPress={() => setConfirm(false)} />
            </>
          ) : (
            <Button danger label="退出登录" onPress={() => setConfirm(true)} />
          )}
        </ScrollView>
      ) : !data || !sync.ready ? (
        <View style={[grow, { justifyContent: "center" }]}>
          {sync.failure ? (
            <Empty icon="refresh" title="等待重新连接" hint="网络恢复后会自动同步。" />
          ) : (
            <ActivityIndicator color={p.active} />
          )}
        </View>
      ) : screen.type === "inbox" ? (
        <Inbox go={go} data={data} />
      ) : screen.type === "rooms" ? (
        <Rooms go={go} data={data} />
      ) : screen.type === "files" ? (
        <Files go={go} data={data} />
      ) : screen.type === "preview" && data.rooms.some((r) => r.id === screen.file.roomId) ? (
        <Preview key={screen.file.id} file={screen.file} actions={actions} />
      ) : screen.type === "task" && task && room ? (
        <Task
          key={task.id + ":" + task.attempts}
          room={room}
          job={task}
          actions={actions}
          canAct={data.canAct}
        />
      ) : screen.type === "room" && room && data.timeline?.roomId === room.id ? (
        <Room
          drafts={drafts}
          key={path}
          room={room}
          timeline={data.timeline}
          history={!!(screen.before || screen.focus)}
          canAct={data.canAct}
          actions={actions}
        />
      ) : (
        <View style={[grow, page]}>
          <Empty icon="check" title="这项内容已更新或移除" />
          <Button quiet label="返回待处理" onPress={() => go({ type: "inbox" })} />
        </View>
      )}
      {!detail && (
        <View style={[row, { gap: 0, borderTopWidth: 1, borderColor: p.line, paddingVertical: 7 }]}>
          {tabs.map((tab) => {
            const active = screen.type === tab.type;
            const color = active ? p.active : p.muted;
            return (
              <Tap
                key={tab.type}
                label={tab.label}
                selected={active}
                onPress={() => go({ type: tab.type })}
                style={[grow, { gap: 3, minHeight: 50, alignItems: "center" }]}
              >
                <Icon name={tab.icon} color={color} />
                <Label bold={active} size={12} color={color}>
                  {tab.label}
                </Label>
              </Tap>
            );
          })}
        </View>
      )}
    </>
  );
}

export default function App() {
  const p = usePalette();
  const [session, setSession] = useState<Session | null>();
  const [notice, setNotice] = useState("");
  useEffect(() => {
    void restore().then(setSession, () => {
      setNotice("无法读取登录信息，请重新连接。");
      setSession(null);
    });
  }, []);
  const clear = useCallback((message: string) => {
    setSession(null);
    setNotice(message);
    void save(null).catch(() => setNotice("请在电脑的设备设置中断开这台手机。"));
  }, []);
  async function connect(value: Session) {
    try {
      await save(value);
    } catch (e) {
      await createClient(value)
        .logout()
        .catch(() => {});
      throw e;
    }
    setSession(value);
    setNotice("");
  }
  return (
    <SafeAreaProvider>
      <StatusBar barStyle={useColorScheme() === "dark" ? "light-content" : "dark-content"} />
      <SafeAreaView style={[grow, { backgroundColor: p.bg }]}>
        <KeyboardAvoidingView
          style={{ flex: 1, width: "100%", maxWidth: 680, alignSelf: "center" }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          {session === undefined ? (
            <ActivityIndicator color={p.active} />
          ) : session ? (
            <Connected session={session} clear={clear} />
          ) : (
            <Pair connect={connect} notice={notice} />
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
