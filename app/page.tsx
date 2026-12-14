// @/app/page.tsx
import { Chat } from "@/components/chat";
import { getMockMode } from "@/lib/config";

// Read MOCK when the page is requested, not when the app is built
export const dynamic = "force-dynamic";

export default function Home() {
  return <Chat mockMode={getMockMode()} />;
}
