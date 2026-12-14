import type { Metadata } from "next";

export const metadata: Metadata = {
  title: {
    default: "Avviare Educational Hub",
    template: "Avviare Educational Hub | %s",
  },
  icons: {
    icon: "/static/assests/avviare-crest.png",
    shortcut: "/static/assests/avviare-crest.png",
    apple: "/static/assests/avviare-crest.png",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
        <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/admin-lte@3.2/dist/css/adminlte.min.css" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/overlayscrollbars@1.13.1/css/OverlayScrollbars.min.css" />
        <link rel="stylesheet" href="/portal.css?v=20261214" />
      </head>
      <body>{children}</body>
    </html>
  );
}
