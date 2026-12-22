import { useEffect, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  FlatList,
  View,
  Image,
  Modal,
  KeyboardAvoidingView,
  Platform,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from "react-native";
import { randomUUID } from "expo-crypto";
import { launchImageLibraryAsync, type ImagePickerAsset } from "expo-image-picker";
import type { MobileRoom, MobileMessage, MobileSync } from "@superhive/protocol/mobile";
import { LIMITS } from "@superhive/protocol";
import { submissionId } from "./client";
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

function imageForm(photo: ImagePickerAsset) {
  const form = new FormData();
  if (photo.file) form.append("file", photo.file);
  else
    form.append("file", {
      uri: photo.uri,
      type: photo.mimeType ?? "image/jpeg",
      name: photo.fileName ?? "image.jpg",
    } as unknown as Blob);
  return form;
}

// 草稿仅限当前登录会话内存，换房间或查看附件不会混发，退出时随页面销毁。
export type Draft = {
  content: string;
  photo?: ImagePickerAsset;
  upload?: string;
  attempt: ReturnType<typeof submissionId>;
};
function Composer({
  room,
  actions,
  drafts,
}: {
  room: MobileRoom;
  actions: Actions;
  drafts: Map<string, Draft>;
}) {
  const { busy, disabled, client, perform } = actions;
  const p = usePalette();
  const insets = useSafeAreaInsets();
  const saved = drafts.get(room.id);
  const [draft, setDraft] = useState(saved?.content ?? "");
  const [picker, setPicker] = useState(false);
  const [filter, setFilter] = useState("");
  const [photo, setPhoto] = useState<ImagePickerAsset | undefined>(saved?.photo);
  const [hint, setHint] = useState("");
  const upload = useRef<string | undefined>(saved?.upload);
  const [attempt] = useState(() => saved?.attempt ?? submissionId(randomUUID));
  useEffect(() => {
    if (draft || photo)
      drafts.set(room.id, { content: draft, photo, upload: upload.current, attempt });
    else drafts.delete(room.id);
  }, [drafts, room.id, draft, photo, attempt, busy]);
  async function pick() {
    setHint("");
    try {
      const result = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.88 });
      if (result.canceled || !result.assets[0]) return;
      upload.current = undefined;
      setPhoto(result.assets[0]);
    } catch {
      setHint("无法选择图片，请检查相册权限。");
    }
  }
  async function send() {
    if (disabled || (!draft.trim() && !photo)) return;
    const ok = await perform(async () => {
      if (photo && !upload.current)
        upload.current = (await client.upload(room.id, imageForm(photo))).id;
      const input = {
        type: "message.send" as const,
        content: draft.trim(),
        attachmentIds: upload.current ? [upload.current] : [],
      };
      await client.act(room.id, { ...input, clientMessageId: attempt.get(input) });
    });
    if (ok) {
      attempt.clear();
      setDraft("");
      setPhoto(undefined);
      upload.current = undefined;
      setPicker(false);
    }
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
                      setDraft((value) => "@" + item.username + " " + value);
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
            onPress={() => {
              setPhoto(undefined);
              upload.current = undefined;
            }}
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
          style={[grow, { maxHeight: 100 }]}
          numberOfLines={1}
          multiline
          editable={!busy}
          value={draft}
          maxLength={LIMITS.maxMessageLength}
          onChangeText={setDraft}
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
  drafts: Map<string, Draft>;
  room: MobileRoom;
  timeline: NonNullable<MobileSync["timeline"]>;
  history: boolean;
  canAct: boolean;
  actions: Actions;
}) {
  const p = usePalette();
  const { go, client } = actions;
  const connected = !actions.disabled;
  const list = useRef<FlatList<MobileMessage>>(null);
  const bottom = useRef(true);
  const [away, setAway] = useState(false);
  const attempted = useRef(0);
  const latest = timeline.messages.at(-1)?.seq ?? 0;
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
    attempted.current = latest;
    void client.act(room.id, { type: "read", seq: latest }).catch(() => {
      attempted.current = 0;
    });
  }, [history, room, canAct, client, connected, latest, away]);
  function scroll({
    nativeEvent: { contentOffset, layoutMeasurement, contentSize },
  }: NativeSyntheticEvent<NativeScrollEvent>) {
    bottom.current = contentSize.height - contentOffset.y - layoutMeasurement.height < 55;
    setAway(!bottom.current);
  }
  return (
    <>
      <FlatList
        ref={list}
        style={grow}
        contentContainerStyle={page}
        data={timeline.messages}
        onScroll={scroll}
        scrollEventThrottle={100}
        onContentSizeChange={() => {
          if (bottom.current) list.current?.scrollToEnd({ animated: false });
        }}
        ListHeaderComponent={
          timeline.hasEarlier ? (
            <Button
              compact
              quiet
              label="更早的消息"
              onPress={() =>
                go({ type: "room", room: room.id, before: timeline.messages[0]?.seq }, true)
              }
            />
          ) : undefined
        }
        ListEmptyComponent={
          timeline.missing ? (
            <Empty icon="chat" title="原消息已撤回或清理" />
          ) : (
            <Empty
              icon="chat"
              title="还没有消息"
              hint={canAct ? "选择一个 Agent，发出第一个任务。" : undefined}
            />
          )
        }
        renderItem={({ item: m }) => {
          const job = room.tasks.find((t) => t.question?.id === m.id);
          const mine = m.senderId === room.memberId;
          const highlighted = history && !timeline.missing && m.seq === latest;
          return (
            <View style={{ gap: 8 }}>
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
        }}
      />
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
              onPress={() => list.current?.scrollToEnd({ animated: false })}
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
