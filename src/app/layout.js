import "./globals.css";
import { ToastProvider } from "@/components/ui/Toast";
import CostLedgerSidebar from "@/components/cost/CostLedgerSidebar";

export const metadata = {
  title: "Footage Generator",
  description:
    "Generate consistent AI-powered video clips for training modules.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <ToastProvider>
          {/* App content keeps Shreya's existing layout, constrained to the
              left of the screen; the Live Ledger occupies the right column. */}
          <div className="flex min-h-screen">
            <main className="min-w-0 flex-1">{children}</main>
            <CostLedgerSidebar />
          </div>
        </ToastProvider>
      </body>
    </html>
  );
}
