import { useCallback, useEffect, useRef, useState } from "react";
import type { MobileAccess, MobilePairCode } from "@superhive/protocol/mobile";
import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { copyTextToClipboard } from "./clipboard";
import { confirmAction } from "./confirm-dialog";
import { Disclosure } from "./disclosure";
import { t } from "./i18n";
import type { LocalAgentsState } from "./local-agents";
import { Select } from "./select";
import { Tooltip } from "./tooltip";

type Props = { local: Pick<LocalAgentsState, "mobileDevices" | "pairMobile" | "revokeMobile"> };

export function MobileDevicesPanel({ local }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Disclosure
      className="mobile-access"
      summary={t("手机配对")}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      {open && <Pairing local={local} />}
    </Disclosure>
  );
}

function Pairing({ local: { mobileDevices, pairMobile, revokeMobile } }: Props) {
  const [data, setData] = useState<MobileAccess>();
  const [grants, setGrants] = useState<MobileAccess["choices"]>([]);
  const [canAct, setCanAct] = useState(false);
  const [pair, setPair] = useState<MobilePairCode>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);
  const generation = useRef(0);
  const current = useRef<string | undefined>(undefined);
  const reload = useCallback(async () => {
    const request = ++generation.current;
    try {
      const result = await mobileDevices();
      if (request !== generation.current) return;
      setError(false);
      setData(result);
      if (current.current && !result.pending.includes(current.current)) {
        current.current = undefined;
        setPair(undefined);
      }
    } catch {
      if (request === generation.current) setError(true);
    }
  }, [mobileDevices]);
  const cancel = useCallback(() => {
    const id = current.current;
    current.current = undefined;
    if (id) void revokeMobile(id, true).catch(() => setError(true));
    setPair(undefined);
  }, [revokeMobile]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => {
      mounted.current = false;
      generation.current++;
      if (current.current) void revokeMobile(current.current, true).catch(() => {});
    };
  }, [reload, revokeMobile]);
  useEffect(() => {
    if (!pair) return;
    const timer = window.setInterval(() => {
      if (Date.parse(pair.expiresAt) <= Date.now()) cancel();
      else void reload();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [pair, reload, cancel]);
  const create = async () => {
    setBusy(true);
    setError(false);
    setCopied(false);
    try {
      const code = await pairMobile({
        grants: grants.map(({ roomId, memberId }) => ({ roomId, memberId })),
        canAct,
      });
      if (!mounted.current) {
        await revokeMobile(code.id, true);
        return;
      }
      generation.current++;
      current.current = code.id;
      setPair(code);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  const available =
    data?.choices.filter((choice) => !grants.some((g) => g.roomId === choice.roomId)) ?? [];
  return (
    <div className="mobile-access-body">
      {data && (
        <>
          {pair ? (
            <div className="owner-pair">
              <img src={pair.qrDataUrl} width={176} height={176} alt={t("手机配对码")} />
              <div>
                <p>{t("用 SuperHive App 扫码，5 分钟内仅限一次。")}</p>
                <p>{new URL(pair.code).origin}</p>
                <p>
                  {canAct ? t("可派活和回答") : t("只读")} · {grants.map((c) => c.name).join(", ")}
                </p>
                <div className="owner-pair-actions">
                  <Button
                    size="sm"
                    onClick={() =>
                      void copyTextToClipboard(pair.code).then(
                        () => setCopied(true),
                        () => setError(true),
                      )
                    }
                  >
                    {copied ? t("已复制") : t("复制配对码")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={cancel}>
                    {t("取消配对")}
                  </Button>
                </div>
              </div>
            </div>
          ) : !data.origin ? (
            <p className="settings-note">
              {t("请先保存手机可访问的 HTTPS 对外地址，再重新展开手机配对。")}
            </p>
          ) : !data.choices.length ? (
            <p className="settings-note">{t("先在电脑上加入一个房间。")}</p>
          ) : (
            <>
              <p className="settings-note">{data.origin}</p>
              {grants.length > 0 && (
                <ul className="owner-devices">
                  {grants.map((choice) => (
                    <li key={choice.memberId}>
                      <span>
                        <strong>{choice.name}</strong>
                        <small>{choice.username}</small>
                      </span>
                      <Button
                        size="sm"
                        disabled={busy}
                        variant="ghost"
                        onClick={() => setGrants(grants.filter((g) => g !== choice))}
                      >
                        {t("移除")}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {available.length > 0 && grants.length < 12 && (
                <Select
                  aria-label={t("添加房间和署名")}
                  placeholder={t("添加房间和署名")}
                  value=""
                  disabled={busy}
                  options={available.map((c) => ({
                    value: c.memberId,
                    label: c.name + " · " + c.username + " (#" + c.roomId + ")",
                  }))}
                  onChange={(value) => {
                    const choice = available.find((c) => c.memberId === value);
                    if (choice) setGrants([...grants, choice]);
                  }}
                />
              )}
              <label>
                <Checkbox
                  checked={canAct}
                  disabled={busy}
                  onChange={(e) => setCanAct(e.target.checked)}
                />
                {t("允许以房主身份派活、回答和停止任务")}
              </label>
              <p className="settings-note">
                {canAct
                  ? t("仅配对自己的手机。Agent 可能操作这台电脑和其他房间。")
                  : t("只读，可查看所选房间的消息和附件。")}
              </p>
              <div>
                <Tooltip content={grants.length ? undefined : t("先添加房间和署名")}>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!grants.length}
                    loading={busy}
                    onClick={create}
                  >
                    {t("生成手机配对码")}
                  </Button>
                </Tooltip>
              </div>
            </>
          )}
          {data.devices.length > 0 && (
            <ul className="owner-devices">
              {data.devices.map((device) => (
                <li key={device.id}>
                  <span>
                    <strong>
                      {device.name} · {device.canAct ? t("可派活和回答") : t("只读")}
                    </strong>
                    <small>{device.rooms.join(", ")}</small>
                    <small>
                      {t("有效期至 {0}", { 0: new Date(device.expiresAt).toLocaleString() })}
                    </small>
                  </span>
                  <Button
                    size="sm"
                    tone="danger"
                    onClick={async () => {
                      if (
                        await confirmAction({
                          title: t("断开这台手机？"),
                          message: t("再次连接需要重新扫码。"),
                          confirmLabel: t("断开"),
                          danger: true,
                        })
                      ) {
                        await revokeMobile(device.id).then(reload, () => setError(true));
                      }
                    }}
                  >
                    {t("断开")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error ? (
        <p className="settings-note error" role="alert">
          {t("手机配对操作失败。")}{" "}
          <Button variant="link" size="sm" onClick={reload}>
            {t("刷新")}
          </Button>
        </p>
      ) : !data ? (
        <p className="settings-note">{t("加载中…")}</p>
      ) : null}
    </div>
  );
}
