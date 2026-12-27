import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {title:"Twiggy · Genie",description:"Dietary-aware food discovery and ordering"};
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}
