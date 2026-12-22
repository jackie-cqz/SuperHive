// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MobileDevicesPanel } from "./mobile-devices";

afterEach(cleanup);
function panel(enabled = true, count = 17) {
  const choices = Array.from({ length: count }, (_, i) => ({
    roomId: "room" + i,
    name: "项目 " + (i === 1 ? 0 : i),
    username: "Alex",
    memberId: "member" + i,
  }));
  const access = {
    origin: enabled ? "https://example.org" : null,
    choices,
    pending: [] as string[],
    devices: [],
  };
  const local = {
    mobileDevices: vi.fn(async () => access),
    pairMobile: vi.fn(async () => ({
      id: "temporary",
      expiresAt: new Date(Date.now() + 300000).toISOString(),
      code: "https://example.org/#once",
      qrDataUrl: "data:image/png;base64,AA==",
    })),
    revokeMobile: vi.fn(async () => {}),
  };
  const view = render(<MobileDevicesPanel local={local} />);
  expect(local.mobileDevices).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("手机配对"));
  return { local, view, access };
}

function holdCancellation(local: ReturnType<typeof panel>["local"]) {
  let fail!: () => void;
  local.revokeMobile.mockImplementationOnce(
    () =>
      new Promise<void>((_, reject) => {
        fail = () => reject(Error("offline"));
      }),
  );
  return () => fail();
}

describe("手机配对", () => {
  it("requires a configured HTTPS origin", async () => {
    const { local } = panel(false);
    await screen.findByText(/请先保存手机可访问的/);
    expect(screen.queryByText("生成手机配对码")).toBeNull();
    expect(local.pairMobile).not.toHaveBeenCalled();
  });
  it("distinguishes duplicate names and restores focus when the last available room is selected", async () => {
    panel(true, 2);
    const add = await screen.findByLabelText("添加房间和署名");
    fireEvent.click(add);
    fireEvent.click(await screen.findByRole("option", { name: /room0/ }));
    expect(document.activeElement).toBe(add);
    fireEvent.click(add);
    fireEvent.click(await screen.findByRole("option", { name: /room1/ }));
    expect(screen.getAllByText("项目 0")).toHaveLength(2);
    expect(screen.getByText(/#room0/)).toBeTruthy();
    expect(screen.getByText(/#room1/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("checkbox"));
    const remove = screen.getAllByRole("button", { name: "移除" })[0]!;
    remove.focus();
    fireEvent.click(remove);
    expect(document.activeElement).toBe(screen.getByLabelText("添加房间和署名"));
  });
  it.each(["redeemed", "cancelled"])("returns to read only after the code was %s", async (how) => {
    const { local } = panel(true, 2);
    fireEvent.click(await screen.findByLabelText("添加房间和署名"));
    fireEvent.click(await screen.findByRole("option", { name: /room0/ }));
    fireEvent.click(screen.getByRole("checkbox"));
    vi.useFakeTimers();
    try {
      await act(async () => {
        fireEvent.click(screen.getByText("生成手机配对码"));
      });
      expect(screen.getByText(/可派活和回答/).textContent).toContain("#room0");
      const cancel = screen.getByRole("button", { name: "取消配对" });
      expect(document.activeElement).toBe(cancel);
      if (how === "cancelled")
        await act(async () => {
          fireEvent.click(cancel);
        });
      else
        await act(async () => {
          await vi.advanceTimersByTimeAsync(3000);
        });
      const again = screen.getByRole("button", { name: "生成手机配对码" });
      expect(document.activeElement).toBe(again);
      expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
      await act(async () => {
        fireEvent.click(again);
      });
      expect(local.pairMobile).toHaveBeenLastCalledWith(expect.objectContaining({ canAct: false }));
    } finally {
      vi.useRealTimers();
    }
  });
  it.each(["retry", "close", "redeemed"])(
    "retains a failed cancellation until %s",
    async (next) => {
      const { local, view, access } = panel(true, 2);
      fireEvent.click(await screen.findByLabelText("添加房间和署名"));
      fireEvent.click(await screen.findByRole("option", { name: /room0/ }));
      local.mobileDevices.mockResolvedValue({ ...access, pending: ["temporary"] });
      const fail = holdCancellation(local);
      vi.useFakeTimers();
      try {
        await act(async () => {
          fireEvent.click(screen.getByText("生成手机配对码"));
        });
        const cancel = screen.getByRole("button", { name: "取消配对" });
        fireEvent.click(cancel);
        expect(cancel.getAttribute("aria-busy")).toBe("true");
        fireEvent.click(cancel);
        expect(local.revokeMobile).toHaveBeenCalledOnce();
        expect(screen.getByAltText("手机配对码")).toBeTruthy();
        expect(screen.queryByText("生成手机配对码")).toBeNull();
        await act(async () => {
          fail();
        });
        expect(document.activeElement).toBe(cancel);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(3000);
        });
        expect(screen.getByRole("alert").textContent).toContain("配对码可能仍有效");
        expect(screen.getByAltText("手机配对码")).toBeTruthy();
        if (next === "close") view.unmount();
        else {
          if (next === "retry")
            await act(async () => {
              fireEvent.click(cancel);
            });
          else {
            local.mobileDevices.mockResolvedValue(access);
            await act(async () => {
              await vi.advanceTimersByTimeAsync(3000);
            });
          }
          expect(screen.queryByRole("alert")).toBeNull();
          expect(screen.queryByAltText("手机配对码")).toBeNull();
          expect(document.activeElement).toBe(
            screen.getByRole("button", { name: "生成手机配对码" }),
          );
          view.unmount();
        }
        expect(local.revokeMobile).toHaveBeenCalledTimes(next === "redeemed" ? 1 : 2);
        expect(local.revokeMobile).toHaveBeenLastCalledWith("temporary", true);
      } finally {
        vi.useRealTimers();
      }
    },
  );
  it("ignores a late cancellation error once the server has retired the code", async () => {
    const { local } = panel(true, 2);
    fireEvent.click(await screen.findByLabelText("添加房间和署名"));
    fireEvent.click(await screen.findByRole("option", { name: /room0/ }));
    const fail = holdCancellation(local);
    vi.useFakeTimers();
    try {
      await act(async () => {
        fireEvent.click(screen.getByText("生成手机配对码"));
      });
      fireEvent.click(screen.getByText("取消配对"));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000);
      });
      const generate = screen.getByRole("button", { name: "生成手机配对码" });
      await act(async () => {
        fail();
      });
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByAltText("手机配对码")).toBeNull();
      expect(document.activeElement).toBe(generate);
    } finally {
      vi.useRealTimers();
    }
  });
  it.each([false, true])(
    "selects an explicit room, canAct=%s and cancels pending codes only",
    async (canAct) => {
      const { local, view } = panel();
      const trigger = await screen.findByLabelText("添加房间和署名");
      expect(
        (screen.getByText("生成手机配对码").closest("button") as HTMLButtonElement).disabled,
      ).toBe(true);
      fireEvent.click(trigger);
      const filter = await screen.findByLabelText("过滤");
      fireEvent.change(filter, { target: { value: "room16" } });
      fireEvent.click(await screen.findByRole("option", { name: /room16/ }));
      if (canAct) fireEvent.click(screen.getByRole("checkbox"));
      fireEvent.click(screen.getByText("生成手机配对码"));
      await screen.findByAltText("手机配对码");
      expect(local.pairMobile).toHaveBeenCalledWith({
        canAct,
        grants: [{ roomId: "room16", memberId: "member16" }],
      });
      if (canAct) fireEvent.click(screen.getByText("取消配对"));
      else view.unmount();
      await waitFor(() => expect(local.revokeMobile).toHaveBeenCalledWith("temporary", true));
    },
  );
});
