import { EmailAppChooser } from "@/components/email-app-chooser";
import { SocialLinks } from "@/components/social-links";

const EMAIL = "contact@csecneab.ro";
const PHONE = "+40742583105";

const linkStyle =
  "font-semibold text-white underline-offset-2 transition hover:underline";

// The contact details every public page ends with. `children` are the page's own
// footer links, shown below them.
export function SiteFooter({ id, children }: { id?: string; children?: React.ReactNode }) {
  return (
    <footer id={id} className="site-footer scroll-mt-6 bg-brand-navy px-5 py-8 text-white">
      <div className="mx-auto max-w-7xl text-sm">
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <p className="font-serif text-lg font-bold">
              Consiliul Școlar al Elevilor CNEAB Brașov
            </p>
            <address className="mt-2 not-italic leading-6 text-white/75">
              Colegiul Național Economic „Andrei Bârseanu”
              <br />
              Strada Școlii nr. 11, Etaj 2, Sala A2
              <br />
              500059 Brașov, jud. Brașov, România
            </address>
          </div>
          <div className="sm:justify-self-end">
            <p className="font-serif text-lg font-bold">Contact</p>
            <ul className="mt-2 grid gap-2 leading-6 text-white/75">
              <li>
                E-mail:{" "}
                <EmailAppChooser email={EMAIL} className={linkStyle}>
                  {EMAIL}
                </EmailAppChooser>
              </li>
              <li>
                Telefon:{" "}
                <a href={`tel:${PHONE}`} className={linkStyle}>
                  (+40) 742 583 105
                </a>
              </li>
              <li className="break-words">
                Instagram/TikTok: <SocialLinks className={linkStyle} />
              </li>
            </ul>
          </div>
        </div>
        {children && (
          <div className="mt-6 flex flex-col gap-3 border-t border-white/15 pt-6 sm:flex-row sm:items-center sm:justify-between">
            {children}
          </div>
        )}
        <p className="mt-6 text-xs leading-5 text-white/65">
          © Consiliul Școlar al Elevilor din cadrul Colegiului Național Economic
          „Andrei Bârseanu” Brașov. Toate drepturile sunt rezervate.
        </p>
      </div>
    </footer>
  );
}
