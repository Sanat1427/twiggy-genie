import "./style.css";
export const metadata = {
  title: "Twiggy • Genie",
  description: "Find your next meal with Genie.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
