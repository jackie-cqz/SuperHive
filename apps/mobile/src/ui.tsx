import logo from "../../desktop/build/icon.png";
import { useState, type ReactNode } from "react";
import {
  View,
  Text,
  Image,
  Pressable,
  TextInput,
  useColorScheme,
  ActivityIndicator,
  type StyleProp,
  type ViewStyle,
  type TextStyle,
  type TextInputProps,
} from "react-native";
import Svg, { Path } from "react-native-svg";

const day = {
  bg: "#FFFFFF",
  surface: "#F2F5F9",
  ink: "#111D32",
  muted: "#566782",
  line: "#DDE5EF",
  active: "#1559D6",
  blue: "#155BE0",
  tint: "#EAF2FF",
  green: "#057355",
  amber: "#935004",
  warning: "#FFF2DE",
  danger: "#BA3045",
  bad: "#FFEDF1",
};
const night = {
  bg: "#101928",
  surface: "#1D2A3E",
  ink: "#F1F6FF",
  muted: "#ACBDD6",
  line: "#304056",
  active: "#8CB6FF",
  blue: "#2465E8",
  tint: "#1C335A",
  green: "#5EE2B6",
  amber: "#FFC36F",
  warning: "#422F1C",
  danger: "#FF9CAF",
  bad: "#482632",
};
export function usePalette() {
  return useColorScheme() === "dark" ? night : day;
}
export const row: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 10 };
export const grow: ViewStyle = { flex: 1, minWidth: 0 };
export const page: ViewStyle = { paddingHorizontal: 20, paddingVertical: 18, gap: 14 };
const lines = {
  inbox: "M3 13 6 5h12l3 8v6H3z M3 13h5l2 3h4l2-3h5",
  chat: "M4 4h16v13H9l-5 4z M8 9h8 M8 13h5",
  folder: "M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v11H3Z M3 10h18",
  user: "M5 21a7 7 0 0 1 14 0 M8 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0",
  back: "m15 5-7 7 7 7",
  next: "m9 5 7 7-7 7",
  check: "m4 12 5 5L20 6",
  close: "m6 6 12 12M6 18 18 6",
  send: "m3 3 18 9-18 9 4-9z M7 12h13",
  refresh: "M20 11a8 8 0 1 0-2 6 M20 4v7h-7",
  scan: "M8 3H3v5 M16 3h5v5 M3 16v5h5 M16 21h5v-5 M3 12h18",
  image: "M3 4h18v16H3z M3 17l6-6 4 4 3-3 5 5 M15 8h.1",
  file: "M6 3h8l5 5v13H6z M14 3v6h5 M9 13h7 M9 17h5",
  download: "M12 3v12 M7 10l5 5 5-5 M4 15v5h16v-5",
  search: "M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14 M15 15l6 6",
  plus: "M12 4v16 M4 12h16",
  stop: "M5 5h14v14H5z",
  terminal: "M5 6l5 6-5 6 M12 18h7",
  play: "M7 4l12 8-12 8z",
};
export type Glyph = keyof typeof lines;
export function Icon({ name, size = 22, color }: { name: Glyph; size?: number; color?: string }) {
  const p = usePalette();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={lines[name]}
        stroke={color ?? p.ink}
        strokeWidth={1.9}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
export function Label({
  children,
  size = 15,
  bold,
  color,
  style,
  lines,
  selectable,
}: {
  children: ReactNode;
  size?: number;
  bold?: boolean;
  color?: string;
  style?: StyleProp<TextStyle>;
  lines?: number;
  selectable?: boolean;
}) {
  const p = usePalette();
  return (
    <Text
      numberOfLines={lines}
      selectable={selectable}
      style={[
        {
          fontSize: size,
          lineHeight: Math.ceil(size * 1.45),
          fontWeight: bold ? "700" : "400",
          color: color ?? p.ink,
          flexShrink: 1,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
type TapProps = {
  label: string;
  children: ReactNode;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  selected?: boolean;
};
export function Tap({ label, children, onPress, style, disabled, selected }: TapProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        { minHeight: 44, justifyContent: "center" },
        style,
        { opacity: disabled ? 0.45 : pressed ? 0.63 : 1 },
      ]}
    >
      {children}
    </Pressable>
  );
}
export function Button({
  label,
  icon,
  onPress,
  disabled,
  busy,
  quiet,
  danger,
  compact,
}: {
  label: string;
  icon?: Glyph;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  quiet?: boolean;
  danger?: boolean;
  compact?: boolean;
}) {
  const p = usePalette(),
    color = danger ? p.danger : quiet ? p.active : "#fff";
  return (
    <Tap
      label={label}
      onPress={onPress}
      disabled={disabled || busy}
      style={[
        row,
        {
          backgroundColor: danger ? p.bad : quiet ? p.tint : p.blue,
          borderRadius: 13,
          paddingVertical: compact ? 10 : 14,
          paddingHorizontal: 16,
          minHeight: compact ? 44 : 52,
        },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : icon ? (
        <Icon name={icon} color={color} size={19} />
      ) : null}
      <Label bold size={compact ? 14 : 16} color={color}>
        {label}
      </Label>
    </Tap>
  );
}
export function Tool({
  name,
  label,
  onPress,
  disabled,
  color,
}: {
  name: Glyph;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color?: string;
}) {
  return (
    <Tap
      onPress={onPress}
      label={label}
      disabled={disabled}
      style={{ width: 44, alignItems: "center" }}
    >
      <Icon name={name} color={color} />
    </Tap>
  );
}
export function Field(props: TextInputProps) {
  const p = usePalette(),
    [focused, setFocused] = useState(false);
  return (
    <TextInput
      placeholderTextColor={p.muted}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      {...props}
      style={[
        {
          minHeight: 46,
          maxHeight: 138,
          fontSize: 16,
          lineHeight: 23,
          color: p.ink,
          paddingHorizontal: 13,
          paddingVertical: 11,
          backgroundColor: p.surface,
          borderRadius: 12,
          borderColor: focused ? p.active : p.line,
          borderWidth: 1,
        },
        props.style,
      ]}
    />
  );
}
export function Brand({ size = 33 }: { size?: number }) {
  return <Image source={logo} style={{ width: size, height: size, borderRadius: size * 0.23 }} />;
}
export function Avatar({ name }: { name: string }) {
  const p = usePalette(),
    cmd = /^codex/i.test(name);
  return (
    <View
      style={{
        width: 38,
        height: 38,
        borderRadius: 12,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: cmd ? p.ink : /claude/i.test(name) ? p.warning : p.tint,
      }}
    >
      {cmd ? (
        <Icon name="terminal" color={p.bg} size={24} />
      ) : (
        <Label bold color={/claude/i.test(name) ? p.amber : p.active} size={17}>
          {Array.from(name)[0]?.toUpperCase()}
        </Label>
      )}
    </View>
  );
}
export function Badge({
  text,
  tone = "blue",
}: {
  text: string;
  tone?: "blue" | "warn" | "bad" | "done";
}) {
  const p = usePalette();
  return (
    <View
      style={{
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 7,
        backgroundColor:
          tone === "warn"
            ? p.warning
            : tone === "bad"
              ? p.bad
              : tone === "done"
                ? p.surface
                : p.tint,
      }}
    >
      <Label
        bold
        size={12}
        color={
          tone === "warn"
            ? p.amber
            : tone === "bad"
              ? p.danger
              : tone === "done"
                ? p.green
                : p.active
        }
      >
        {text}
      </Label>
    </View>
  );
}
export function Empty({ icon, title, hint }: { icon: Glyph; title: string; hint?: string }) {
  const p = usePalette();
  return (
    <View style={{ padding: 26, gap: 8, alignItems: "center" }}>
      <Icon name={icon} size={32} color={p.muted} />
      <Label bold size={17}>
        {title}
      </Label>
      {hint ? (
        <Label color={p.muted} style={{ textAlign: "center" }}>
          {hint}
        </Label>
      ) : null}
    </View>
  );
}
export function Footer({ children }: { children: ReactNode }) {
  const p = usePalette();
  return (
    <View
      style={{
        paddingHorizontal: 18,
        paddingVertical: 12,
        borderTopWidth: 1,
        borderColor: p.line,
        gap: 8,
      }}
    >
      {children}
    </View>
  );
}
export function relative(iso: string) {
  const mins = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
  if (!mins) return "刚刚";
  if (mins < 60) return mins + " 分钟前";
  if (mins < 1440) return Math.floor(mins / 60) + " 小时前";
  const date = new Date(iso);
  return date.getMonth() + 1 + " 月 " + date.getDate() + " 日";
}
