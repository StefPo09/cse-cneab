import { Field } from "@/components/admin-ui";
import { MediaField } from "@/components/media-field";

/** A media link and the text that replaces the image for those who cannot see it. */
export function ImageFields({
  urlName,
  altName,
  urlLabel,
  url = "",
  alt = "",
  httpsOnly = false,
  full = false,
  canUpload,
}: {
  urlName: string;
  altName: string;
  urlLabel: string;
  url?: string | null;
  alt?: string | null;
  /** Only for new content: saved links may predate the HTTPS rule. */
  httpsOnly?: boolean;
  full?: boolean;
  canUpload?: boolean;
}) {
  return (
    <>
      <MediaField
        key={url ?? ""}
        name={urlName}
        label={urlLabel}
        kind="image"
        defaultValue={url}
        httpsOnly={httpsOnly}
        full={full}
        canUpload={canUpload}
      />
      <Field label="Descriere imagine (text alternativ)" full={full}>
        <input
          name={altName}
          maxLength={300}
          placeholder="Ce se vede în imagine"
          defaultValue={alt ?? ""}
          className="admin-input"
        />
      </Field>
    </>
  );
}

const STEPS = [
  [
    "Pregătire",
    "Stabilește tipul, publicul, data publicării, titlul, rezumatul și sursele. Verifică rezultatele înainte de a le prezenta ca oficiale.",
  ],
  [
    "Verificare",
    "Un al doilea membru autorizat verifică numele, datele, locațiile, linkurile și ortografia. Elimină datele personale care nu sunt necesare.",
  ],
  [
    "Imagini și fișiere",
    "Încarcă fișierul sau folosește un link HTTPS stabil, pentru care există drept de utilizare și acordul persoanelor identificabile. Imaginea nu trebuie să expună informații private.",
  ],
  [
    "Text alternativ",
    "Descrie scurt ce se vede. Informația esențială trebuie să apară și în text, ca pagina să poată fi înțeleasă fără imagine.",
  ],
  [
    "Publicare",
    "Deschide pagina publică pe telefon și pe calculator, apoi verifică linkurile și datele.",
  ],
  [
    "Actualizare",
    "Corectează informațiile depășite și arhivează ce nu mai este actual.",
  ],
] as const;

export function PublishingChecklist() {
  return (
    <details className="motion-disclosure mt-4 border border-border-subtle px-3 py-3 text-sm">
      <summary className="cursor-pointer font-semibold text-brand-emerald">
        Verificări înainte de publicare
      </summary>
      <ol className="mt-3 grid list-decimal gap-2 pl-5 text-text-secondary">
        {STEPS.map(([title, text]) => (
          <li key={title}>
            <span className="font-semibold text-brand-navy">{title}:</span> {text}
          </li>
        ))}
      </ol>
    </details>
  );
}
