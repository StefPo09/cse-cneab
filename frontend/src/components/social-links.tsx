/** The council's Instagram and TikTok accounts, which share one name. */
export function SocialLinks({ className }: { className: string }) {
  const link = (href: string, label: string) => (
    <a className={className} href={href} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  );

  return (
    <>
      @cne.andrei_barseanu:{" "}
      {link("https://www.instagram.com/cne.andrei_barseanu", "Instagram")}
      {" · "}
      {link("https://www.tiktok.com/@cne.andrei_barseanu", "TikTok")}
    </>
  );
}
