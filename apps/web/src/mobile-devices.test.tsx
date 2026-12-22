// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MobileDevicesPanel } from "./mobile-devices";

afterEach(cleanup);
function panel(enabled = true) {
  const choices = Array.from({ length: 17 }, (_, i) => ({
    roomId: "room" + i,
    name: "项目 " + i,
    username: "Alex",
    memberId: "member" + i,
  }));
  const local = {
    mobileDevices: vi.fn(async () => ({
      origin: enabled ? "https://example.org" : null,
      choices,
      pending: [],
      devices: [],
    })),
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
  return { local, view };
}
describe("手机配对", () => {
  it("requires a configured HTTPS origin", async () => {
    const { local } = panel(false);
    await screen.findByText(/请先保存手机可访问的/);
    expect(screen.queryByText("生成手机配对码")).toBeNull();
    expect(local.pairMobile).not.toHaveBeenCalled();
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
