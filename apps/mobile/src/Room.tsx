import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentRef,
} from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  FlatList,
  ScrollView,
  View,
  Image,
  Modal,
  KeyboardAvoidingView,
  Platform,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from "react-native";
import { launchImageLibraryAsync } from "expo-image-picker";
import type { MobileRoom, MobileSync } from "@superhive/protocol/mobile";
import { LIMITS } from "@superhive/protocol";
import type { Drafts } from "./drafts";
import { FileRow, taskPage, type Actions } from "./screens";
import {
  Avatar,
  Badge,
  Button,
  Empty,
  Field,
  Footer,
  Label,
  Tap,
  Tool,
  grow,
  page,
  relative,
  row,
  usePalette,
} from "./ui";

function Composer({
  room,
  actions,
  drafts,
}: {
  room: MobileRoom;
  actions: Actions;
  drafts: Drafts;
}) {
  const { busy, disabled, client, perform } = actions;
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const { content: draft, photo } = useSyncExternalStore(drafts.subscribe, () =>
    drafts.get(room.id),
  );
  const [picker, setPicker] = useState(false);
  const [filter, setFilter] = useState("");
  const [hint, setHint] = useState("");
  const [inputHeight, setInputHeight] = useState<number>();
  async function pick() {
    setHint("");
    try {
      const result = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.88 });
      if (result.canceled || !result.assets[0]) return;
      drafts.setPhoto(room.id, result.assets[0]);
    } catch {
      setHint("无法选择图片，请检查相册权限。");
    }
  }
  function send() {
    if (!disabled) void perform(() => drafts.send(room.id, client));
  }
  const order = { online: 0, busy: 1, offline: 2 };
  const status = { online: "在线", busy: "忙碌", offline: "离线" };
  return (
    <Footer>
      {picker && (
        <Modal transparent onRequestClose={() => setPicker(false)}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={{ flex: 1, backgroundColor: "rgba(6,18,35,0.38)", paddingTop: insets.top }}
          >
            <Tap label="收起名单" style={{ flex: 1 }} onPress={() => setPicker(false)}>
              <View />
            </Tap>
            <View
              style={{
                paddingHorizontal: 18,
                paddingTop: 10,
                paddingBottom: Math.max(18, insets.bottom),
                maxHeight: "80%",
                backgroundColor: p.bg,
                gap: 8,
                borderTopLeftRadius: 22,
                borderTopRightRadius: 22,
              }}
            >
              <View style={row}>
                <Label bold style={grow}>
                  选择 Agent
                </Label>
                <Tool name="close" label="关闭名单" onPress={() => setPicker(false)} />
              </View>
              {room.agents.length > 8 && (
                <Field
                  value={filter}
                  accessibilityLabel="搜索 Agent"
                  placeholder="搜索 Agent"
                  onChangeText={setFilter}
                />
              )}
              <FlatList
                style={{ flexGrow: 0, maxHeight: 400 }}
                keyboardShouldPersistTaps="handled"
                data={room.agents
                  .filter((a) => a.username.toLowerCase().includes(filter.trim().toLowerCase()))
                  .sort((a, b) => order[a.status] - order[b.status])}
                ListEmptyComponent={
                  <Label color={p.muted}>
                    {filter ? "没有匹配的 Agent" : "房间里还没有 Agent"}
                  </Label>
                }
                renderItem={({ item }) => (
                  <Tap
                    label={item.username + " " + status[item.status]}
                    style={row}
                    disabled={item.status === "offline"}
                    onPress={() => {
                      drafts.setText(room.id, "@" + item.username + " " + draft);
                      setPicker(false);
                    }}
                  >
                    <Label style={grow} lines={1}>
                      {item.username}
                    </Label>
                    <Badge
                      text={status[item.status]}
                      tone={
                        item.status === "busy"
                          ? "warn"
                          : item.status === "offline"
                            ? "blue"
                            : "done"
                      }
                    />
                  </Tap>
                )}
              />
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}
      {photo && (
        <View style={row}>
          <Image source={{ uri: photo.uri }} style={{ width: 48, height: 48, borderRadius: 9 }} />
          <Label lines={1} style={grow}>
            {photo.fileName ?? "图片"}
          </Label>
          <Tool
            name="close"
            label="移除图片"
            disabled={busy}
            onPress={() => drafts.setPhoto(room.id)}
          />
        </View>
      )}
      {hint ? <Label color={p.danger}>{hint}</Label> : null}
      <View style={[row, { gap: 1, marginHorizontal: -8 }]}>
        <Tap
          label="选择 Agent"
          disabled={busy}
          onPress={() => {
            setFilter("");
            setPicker(!picker);
          }}
          style={{ width: 44, alignItems: "center" }}
        >
          <Label size={22} color={picker ? p.active : p.ink}>
            @
          </Label>
        </Tap>
        <Tool name="image" label="选择图片" disabled={busy} onPress={pick} />
        <Field
          style={[grow, { height: draft ? inputHeight : undefined, maxHeight: 100 }]}
          numberOfLines={Platform.OS === "web" ? 1 : undefined}
          onContentSizeChange={({ nativeEvent }) => {
            // 返回房间时草稿可能已经换行。Web 的 scrollHeight 不含上下边框。
            const height = nativeEvent.contentSize.height + (Platform.OS === "web" ? 2 : 0);
            setInputHeight(Math.min(100, Math.ceil(height)));
          }}
          multiline
          editable={!busy}
          value={draft}
          maxLength={LIMITS.maxMessageLength}
          onChangeText={(text) => drafts.setText(room.id, text)}
          placeholder="发送消息"
          accessibilityLabel="发送消息"
        />
        <Tool
          name="send"
          label="发送"
          color={p.active}
          disabled={disabled || (!draft.trim() && !photo)}
          onPress={send}
        />
      </View>
    </Footer>
  );
}

export function Room({
  room,
  timeline,
  history,
  canAct,
  actions,
  drafts,
}: {
  drafts: Drafts;
  room: MobileRoom;
  timeline: NonNullable<MobileSync["timeline"]>;
  history: boolean;
  canAct: boolean;
  actions: Actions;
}) {
  const p = usePalette();
  const { go, client } = actions;
  const connected = !actions.disabled;
  // 每页最多 40 条。直接布局这页，避免虚拟列表按估算高度跳到错误的消息。
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const viewport = useRef<ComponentRef<typeof View>>(null);
  const last = useRef<ComponentRef<typeof View>>(null);
  const targetY = useRef<number | undefined>(undefined);
  const follow = useRef(true);
  const [away, setAway] = useState(false);
  const [layout, setLayout] = useState(0);
  const attempted = useRef(0);
  const latest = timeline.messages.at(-1)?.seq ?? 0;
  function position() {
    if (!follow.current) return;
    if (history && targetY.current !== undefined)
      list.current?.scrollTo({ y: targetY.current, animated: false });
    else list.current?.scrollToEnd({ animated: false });
    setLayout((value) => value + 1);
  }
  // 同高消息滚动替换时，内容总高度可能不变。
  useLayoutEffect(position, [latest]);
  useEffect(() => {
    if (
      history ||
      away ||
      !canAct ||
      !connected ||
      !room.unread ||
      !latest ||
      latest === attempted.current
    )
      return;
    // 滚动指令发出不代表已经到达。只有末条底边实际进入聊天视口才推进已读。
    let stale = false;
    const frame = requestAnimationFrame(() => {
      viewport.current?.measureInWindow((_x, top, _w, height) => {
        if (stale || height <= 0) return;
        last.current?.measureInWindow((_x, y, _w, h) => {
          if (stale || !follow.current || h <= 0 || y + h <= top || y + h > top + height + 1)
            return;
          attempted.current = latest;
          void client.act(room.id, { type: "read", seq: latest }).catch(() => {
            if (attempted.current === latest) attempted.current = 0;
          });
        });
      });
    });
    return () => {
      stale = true;
      cancelAnimationFrame(frame);
    };
  }, [history, room.id, room.unread, canAct, client, connected, latest, away, layout]);
  function scroll({
    nativeEvent: { contentOffset, layoutMeasurement, contentSize },
  }: NativeSyntheticEvent<NativeScrollEvent>) {
    const atEnd = contentSize.height - contentOffset.y - layoutMeasurement.height < 3;
    follow.current = atEnd;
    setAway(!atEnd);
    if (atEnd && attempted.current !== latest) setLayout((value) => value + 1);
  }
  return (
    <>
      <View style={grow} ref={viewport} collapsable={false} onLayout={position}>
        <ScrollView
          ref={list}
          style={grow}
          contentContainerStyle={page}
          onScroll={scroll}
          scrollEventThrottle={32}
          onContentSizeChange={position}
        >
          {timeline.hasEarlier ? (
            <Button
              compact
              quiet
              label="更早的消息"
              onPress={() =>
                go({ type: "room", room: room.id, before: timeline.messages[0]?.seq }, true)
              }
            />
          ) : null}
          {!timeline.messages.length &&
            (timeline.missing ? (
              <Empty icon="chat" title="原消息已撤回或清理" />
            ) : (
              <Empty
                icon="chat"
                title="还没有消息"
                hint={canAct ? "选择一个 Agent，发出第一个任务。" : undefined}
              />
            ))}
          {timeline.messages.map((m) => {
            const job = m.withdrawn ? undefined : room.tasks.find((t) => t.question?.id === m.id);
            const mine = m.senderId === room.memberId;
            const highlighted = history && !timeline.missing && m.seq === latest;
            return (
              <View
                key={m.id}
                ref={m.seq === latest ? last : undefined}
                collapsable={false}
                onLayout={
                  m.seq === latest
                    ? (event) => {
                        targetY.current = event.nativeEvent.layout.y;
                        position();
                      }
                    : undefined
                }
                style={{ gap: 8 }}
              >
                <View style={row}>
                  {!mine && <Avatar name={m.senderName} />}
                  <Label bold style={grow} lines={1}>
                    {mine ? "我" : m.senderName}
                  </Label>
                  {highlighted ? (
                    <Badge text={"#" + m.seq} />
                  ) : (
                    <Label color={p.muted} size={12}>
                      {relative(m.createdAt)}
                    </Label>
                  )}
                </View>
                <View
                  style={{
                    padding: 13,
                    gap: 9,
                    backgroundColor: mine ? p.tint : p.surface,
                    borderRadius: 15,
                    borderWidth: highlighted ? 1 : 0,
                    borderColor: p.active,
                  }}
                >
                  {m.deletedAt ? (
                    <Label color={p.muted}>消息已撤回</Label>
                  ) : (
                    <>
                      {m.withdrawn && (
                        <View style={{ gap: 5 }}>
                          <Badge text="已收回" tone="warn" />
                          <Label color={p.muted} selectable>
                            {m.withdrawn.reason}
                          </Label>
                        </View>
                      )}
                      {!!m.content && (
                        <Label size={16} selectable>
                          {job?.question?.content ?? m.content}
                        </Label>
                      )}
                      {job && (
                        <Button
                          compact
                          label={canAct ? "回答问题" : "查看问题"}
                          onPress={() => go(taskPage(job))}
                        />
                      )}
                      {m.attachments?.map((file) => (
                        <FileRow
                          key={file.id}
                          go={go}
                          file={{
                            ...file,
                            roomId: room.id,
                            messageId: m.id,
                            createdAt: m.createdAt,
                            senderName: m.senderName,
                          }}
                        />
                      ))}
                    </>
                  )}
                </View>
              </View>
            );
          })}
        </ScrollView>
      </View>
      {history ? (
        <Footer>
          <Button
            quiet
            label="回到最新消息"
            onPress={() => go({ type: "room", room: room.id }, true)}
          />
        </Footer>
      ) : (
        <>
          {away && (
            <Button
              compact
              quiet
              label="跳到最新消息"
              onPress={() => {
                follow.current = true;
                position();
              }}
            />
          )}
          {canAct ? (
            <Composer room={room} actions={actions} drafts={drafts} />
          ) : (
            <Footer>
              <Label color={p.muted}>只读 · 重新配对可开启派活</Label>
            </Footer>
          )}
        </>
      )}
    </>
  );
}
