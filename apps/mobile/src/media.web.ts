import type { MobileArtifact } from "@superhive/protocol/mobile";
import type { Client } from "./client";
export async function download(client: Client, item: MobileArtifact, signal: AbortSignal) {
  const response = await client.file(item.id).fetch();
  const blob = await response.blob();
  signal.throwIfAborted();
  const uri = URL.createObjectURL(blob);
  return {
    uri,
    text: () => blob.text(),
    release: () => URL.revokeObjectURL(uri),
    share: async () => {
      const link = document.createElement("a");
      link.href = uri;
      link.download = item.name;
      link.click();
    },
  };
}
