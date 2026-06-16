import "./globals.css";
import { ToastProvider } from "@/components/ui/Toast";
import CostIndicator from "@/components/cost/CostIndicator";

export const metadata = {
  title: "Footage Generator",
  description:
    "Generate consistent AI-powered video clips for training modules.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <ToastProvider>{children}</ToastProvider>
        <CostIndicator />
      </body>
    </html>
  );
}
